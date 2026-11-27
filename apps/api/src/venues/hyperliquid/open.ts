import { randomBytes } from 'node:crypto'
import { HyperliquidError } from '@nktkas/hyperliquid'
import { ApiRequestError, type OrderParameters } from '@nktkas/hyperliquid/api/exchange'
import { formatPrice, formatSize } from '@nktkas/hyperliquid/utils'
import { type Mode, PRESETS } from '@soba/core'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import { noAnswer } from '../../money/transport'
import { venueClientId } from '../client-id'
import type { OpenOrder, OpenResult } from '../types'
import { agentExchange, converter, info } from './clients'

/**
 * Open (or reduce) a position on Hyperliquid with the user's agent key, the
 * way the docs describe it:
 * - leverage and cross/isolated first (`updateLeverage`), capped at the coin's maximum;
 * - market = an IOC limit with a small price buffer (the SDK's market pattern),
 *   limit = GTC, stop = a market trigger, TWAP = `twapOrder`;
 * - a take-profit and a stop ride in the same action (`normalTpsl`), so they
 *   exist the moment the entry fills, sized to it.
 * The SDK throws if any leg fails; the entry may still have gone through, so
 * every leg's status is read and the receipt says exactly what happened.
 */

export type Status =
  | { filled: { totalSz: string; avgPx: string; oid: number } }
  | { resting: { oid: number } }
  | {
      error: string
    }
  | 'waitingForFill'
  | 'waitingForTrigger'

/**
 * Hyperliquid's "User or API Wallet 0x… does not exist": the key signing isn't
 * approved on this wallet. Never approved, removed, or expired all read the same
 * at Hyperliquid, so the first answer says only that; the check that runs right
 * after it tells which, and the next try gives that reason with its fix.
 */
export const HL_NOT_APPROVED = 'Sōba isn’t approved on this wallet'

/** Hyperliquid's own words for the common refusals, said plainly. */
export function plain(message: string): string {
  if (/could not immediately match/i.test(message)) return 'No one to trade with at that price'
  if (/insufficient margin/i.test(message)) return 'Not enough free margin for that size'
  if (/minimum value of \$?10/i.test(message)) return 'Hyperliquid needs at least $10'
  // Short enough for one lens line: the Result and the record carry it whole.
  if (/(user|api wallet).*does not exist/i.test(message)) return HL_NOT_APPROVED
  if (/cross.*isolated|isolated.*cross|leverage type/i.test(message))
    return 'Close it before switching cross/isolated'
  if (/reduce only/i.test(message)) return 'No position left to reduce'
  return message.replace(/^Order \d+: /, '').slice(0, 90)
}

function statusesOf(error: unknown): Status[] | null {
  if (!(error instanceof ApiRequestError)) return null
  const statuses = (error.response as { response?: { data?: { statuses?: Status[] } } })?.response?.data
    ?.statuses
  return Array.isArray(statuses) ? statuses : null
}

export async function openHyperliquid(input: {
  mode: Mode
  agentKey: `0x${string}`
  order: OpenOrder
}): Promise<OpenResult> {
  const { mode, order } = input
  const coin = order.symbol
  const kind = order.orderType ?? 'market'
  const reduceOnly = order.reduceOnly === true
  try {
    const conv = await converter(mode, coin)
    const asset = conv.getAssetId(coin)
    const szDecimals = conv.getSzDecimals(coin)
    if (asset === undefined || szDecimals === undefined) {
      return { ok: false, headline: `${coin} isn’t on Hyperliquid`, detail: mode === 'test' ? 'Testnet' : '' }
    }
    const [meta, mids] = await Promise.all([info[mode].meta(), info[mode].allMids()])
    const market = meta.universe.find((u) => u.name === coin)
    const maxLeverage = market?.maxLeverage ?? order.leverage
    const leverage = Math.max(1, Math.min(Math.floor(order.leverage), maxLeverage))
    // Some coins trade isolated only; everything else follows the ticket (cross by default).
    const isolated = market?.onlyIsolated === true || order.marginMode === 'isolated'
    const mark = Number(mids[coin])
    if (!(mark > 0)) return { ok: false, headline: `No price for ${coin} right now` }

    // The margin stays what was asked even when the leverage is capped (copies size by margin).
    const notional = (order.sizeUsd / order.leverage) * leverage
    const reference = kind === 'limit' || kind === 'stop' ? (order.price ?? mark) : mark
    const size = formatSize(notional / reference, szDecimals)
    if (!(Number(size) > 0))
      return { ok: false, headline: 'Too small to open', detail: `Raise the size for ${coin}` }

    const exchange = agentExchange(mode, input.agentKey)
    if (!reduceOnly) await exchange.updateLeverage({ asset, isCross: !isolated, leverage })
    const isBuy = order.side === 'long'
    const how = `${leverage}x ${isolated ? 'isolated' : 'cross'}`

    if (kind === 'twap') {
      const res = await exchange.twapOrder({
        twap: { a: asset, b: isBuy, s: size, r: reduceOnly, m: order.twapMinutes ?? 30, t: false },
      })
      const status = res.response.data.status
      return {
        ok: true,
        resting: true,
        headline: `TWAP ${isBuy ? 'buying' : 'selling'} ${formatQty(Number(size))} ${coin}`,
        detail: `over ${order.twapMinutes ?? 30} min · ${how}`,
        venueRef: 'running' in status ? `twap:${status.running.twapId}` : undefined,
      }
    }

    const buffer = (px: number, buying: boolean) =>
      formatPrice(px * (buying ? 1 + PRESETS.marketSlippage : 1 - PRESETS.marketSlippage), szDecimals)
    const cloid = (
      order.clientRef ? venueClientId('hyperliquid', order.clientRef) : `0x${randomBytes(16).toString('hex')}`
    ) as `0x${string}`
    const entry: OrderParameters['orders'][number] =
      kind === 'limit'
        ? {
            a: asset,
            b: isBuy,
            p: formatPrice(order.price ?? mark, szDecimals),
            s: size,
            r: reduceOnly,
            t: { limit: { tif: 'Gtc' } },
            c: cloid,
          }
        : kind === 'stop'
          ? {
              a: asset,
              b: isBuy,
              p: buffer(order.price ?? mark, isBuy),
              s: size,
              r: reduceOnly,
              t: {
                trigger: {
                  isMarket: true,
                  triggerPx: formatPrice(order.price ?? mark, szDecimals),
                  tpsl: 'sl',
                },
              },
              c: cloid,
            }
          : {
              a: asset,
              b: isBuy,
              p: buffer(mark, isBuy),
              s: size,
              r: reduceOnly,
              t: { limit: { tif: 'Ioc' } },
              c: cloid,
            }

    // The protective legs close what the entry opens; a market trigger still needs a worst price.
    const legs = [
      order.takeProfit !== null ? { price: order.takeProfit, tpsl: 'tp' as const } : null,
      order.stop !== null ? { price: order.stop, tpsl: 'sl' as const } : null,
    ].filter((leg) => leg !== null)
    const orders: OrderParameters['orders'] = [
      entry,
      ...legs.map((leg) => ({
        a: asset,
        b: !isBuy,
        p: buffer(leg.price, !isBuy),
        s: size,
        r: true,
        t: { trigger: { isMarket: true, triggerPx: formatPrice(leg.price, szDecimals), tpsl: leg.tpsl } },
      })),
    ]

    let statuses: Status[]
    try {
      const res = await exchange.order({ orders, grouping: legs.length ? 'normalTpsl' : 'na' })
      statuses = res.response.data.statuses as Status[]
    } catch (error) {
      const partial = statusesOf(error)
      if (!partial) throw error
      statuses = partial
    }
    return receiptFrom({
      statuses,
      legs: legs.map((l) => l.tpsl),
      coin,
      kind,
      isBuy,
      reduceOnly,
      size,
      how,
      order,
    })
  } catch (error) {
    if (noAnswer(error)) return { ok: false, unknown: true, headline: 'No answer from Hyperliquid' }
    const message = error instanceof HyperliquidError ? error.message : String(error)
    return { ok: false, headline: 'Hyperliquid said no', detail: plain(message) }
  }
}

/** One receipt from every leg's status: what filled or rests, and which protection didn't make it. */
export function receiptFrom(input: {
  statuses: Status[]
  legs: ('tp' | 'sl')[]
  coin: string
  kind: 'market' | 'limit' | 'stop'
  isBuy: boolean
  reduceOnly: boolean
  size: string
  how: string
  order: OpenOrder
}): OpenResult {
  const { statuses, legs, coin, kind, isBuy, reduceOnly, size, how, order } = input
  const first = statuses[0]
  if (first === undefined || (typeof first === 'object' && 'error' in first)) {
    const reason =
      typeof first === 'object' && 'error' in first ? plain(first.error) : 'No answer for the entry'
    return { ok: false, headline: kind === 'market' ? 'Not filled' : 'Not placed', detail: reason }
  }
  const failed = legs.filter((_, i) => {
    const s = statuses[i + 1]
    return typeof s === 'object' && 'error' in s
  })
  const protectNote = failed.length
    ? ` · ${failed.map((l) => (l === 'tp' ? 'target' : 'stop')).join(' and ')} not set`
    : legs.length
      ? ` · ${legs.map((l) => (l === 'tp' ? 'target' : 'stop')).join(' and ')} set`
      : ''
  const verb = reduceOnly ? (isBuy ? 'Bought back' : 'Sold') : 'Opened'
  const side = isBuy ? 'long' : 'short'

  if (typeof first === 'object' && 'filled' in first) {
    const filled = Number(first.filled.totalSz)
    const avgPx = Number(first.filled.avgPx)
    return {
      ok: true,
      headline: reduceOnly
        ? `${verb} ${formatQty(filled)} ${coin}`
        : `${verb} ${formatQty(filled)} ${coin} ${side}`,
      detail: `at ${formatUsdPrice(avgPx)} · ${how}${protectNote}`,
      venueRef: String(first.filled.oid),
      fillPrice: avgPx,
      size: filled,
    }
  }
  // Resting: a limit on the book, or a stop waiting for its price.
  const oid = typeof first === 'object' && 'resting' in first ? String(first.resting.oid) : undefined
  const at = formatUsdPrice(order.price ?? 0)
  return {
    ok: true,
    resting: true,
    headline:
      kind === 'stop'
        ? `Stop ${isBuy ? 'buy' : 'sell'} ${formatQty(Number(size))} ${coin} at ${at}`
        : `Limit ${isBuy ? 'buy' : 'sell'} ${formatQty(Number(size))} ${coin} at ${at}`,
    detail: `${how} · waiting${protectNote}`,
    venueRef: oid,
  }
}
