import { ApiRequestError } from '@nktkas/hyperliquid/api/exchange'
import { formatPrice, formatSize } from '@nktkas/hyperliquid/utils'
import { type Mode, SPOT_CHART, type SpotChartRange, type SpotPoint } from '@soba/core'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import type { ActionResult, SwapOrder, SwapResult, TransferOrder } from '../types'
import { agentExchange, converter, info } from './clients'
import { plain, type Status } from './open'

/**
 * Spot swaps and spot ↔ perps moves on Hyperliquid, signed by the user's
 * approved agent key:
 * - a swap is an IOC spot order against USDC with a small price buffer
 *   (Hyperliquid's own market orders work the same way); sizes and prices are
 *   rounded by its tick and lot rules for spot;
 * - a move is `agentSendAsset` between the perps ("") and spot balances, and
 *   its destination is always the account itself, never anyone else, so the
 *   key still can't move money out.
 */

export const HL_QUOTE = 'USDC'
/** How far past the mid a swap may fill. */
const SLIPPAGE = 0.01
/** Hyperliquid's smallest order, in dollars. */
export const HL_MIN_ORDER_USD = 10

function statusesOf(error: unknown): Status[] | null {
  if (!(error instanceof ApiRequestError)) return null
  const statuses = (error.response as { response?: { data?: { statuses?: Status[] } } })?.response?.data
    ?.statuses
  return Array.isArray(statuses) ? statuses : null
}

/** The spot coins this network trades against USDC (HYPE, UBTC, UETH…), from its spot list. */
export async function spotCoins(mode: Mode): Promise<string[]> {
  const meta = await info[mode].spotMeta()
  const names = new Map(meta.tokens.map((t) => [t.index, t.name]))
  const out = new Set<string>()
  for (const pair of meta.universe) {
    const [base, quote] = pair.tokens
    const name = base === undefined ? undefined : names.get(base)
    if (names.get(quote ?? -1) === HL_QUOTE && name) out.add(name)
  }
  return [...out]
}

/** A spot coin's mid price in USDC on this network now. */
export async function spotMid(mode: Mode, coin: string): Promise<number | null> {
  const conv = await converter(mode, `${coin}/${HL_QUOTE}`)
  const pairId = conv.getSpotPairId(`${coin}/${HL_QUOTE}`)
  if (!pairId) return null
  const mids = await info[mode].allMids()
  const mid = Number(mids[pairId])
  return mid > 0 ? mid : null
}

/** A spot coin's closes against USDC over a range, from this network's spot pair (oldest first). */
export async function spotHistory(mode: Mode, coin: string, range: SpotChartRange): Promise<SpotPoint[]> {
  const conv = await converter(mode, `${coin}/${HL_QUOTE}`)
  const pairId = conv.getSpotPairId(`${coin}/${HL_QUOTE}`)
  if (!pairId) return []
  const { interval, count, ms } = SPOT_CHART[range]
  const end = Date.now()
  const rows = await info[mode].candleSnapshot({
    coin: pairId,
    interval,
    startTime: end - count * ms,
    endTime: end,
  })
  return rows.map((k) => ({ t: k.t, price: Number(k.c) })).filter((p) => p.price > 0)
}

/** Coins Hyperliquid quotes as perps under another name (its wrapped spot coins). */
const PERP_OF: Record<string, string> = { UBTC: 'BTC', UETH: 'ETH', USOL: 'SOL' }

/** A perp coin's spot name on Hyperliquid ("ETH" → "UETH"; "HYPE" stays "HYPE"). */
export function spotNameOf(coin: string): string {
  return Object.entries(PERP_OF).find(([, perp]) => perp === coin)?.[0] ?? coin
}

/**
 * A coin's market price over a range, from Hyperliquid Mainnet's perp candles
 * (deep, always trading): the reference line for swaps on venues with no
 * candles of their own (a wallet's DEX pools). Stablecoins have no line.
 */
export async function marketHistory(coin: string, range: SpotChartRange): Promise<SpotPoint[]> {
  if (coin === 'USDC' || coin === 'USDT') return []
  const { interval, count, ms } = SPOT_CHART[range]
  const end = Date.now()
  const rows = await info.live
    .candleSnapshot({ coin: PERP_OF[coin] ?? coin, interval, startTime: end - count * ms, endTime: end })
    .catch(() => [])
  return rows.map((k) => ({ t: k.t, price: Number(k.c) })).filter((p) => p.price > 0)
}

export async function swapHyperliquid(input: {
  mode: Mode
  agentKey: `0x${string}`
  order: SwapOrder
}): Promise<SwapResult> {
  const { mode, order } = input
  const buying = order.sell === HL_QUOTE
  const coin = buying ? order.buy : order.sell
  if (order.sell !== HL_QUOTE && order.buy !== HL_QUOTE)
    return {
      ok: false,
      headline: 'Swap through USDC',
      detail: `${order.sell} to USDC, then USDC to ${order.buy}`,
    }
  try {
    const pair = `${coin}/${HL_QUOTE}`
    const conv = await converter(mode, pair)
    const asset = conv.getAssetId(pair)
    const szDecimals = conv.getSzDecimals(pair)
    if (asset === undefined || szDecimals === undefined)
      return {
        ok: false,
        headline: `${coin} isn’t on Hyperliquid spot`,
        detail: mode === 'test' ? 'Testnet' : '',
      }
    const mid = await spotMid(mode, coin)
    if (mid === null) return { ok: false, headline: `No price for ${coin} right now` }
    const size = formatSize(order.amountUsd / mid, szDecimals)
    if (!(Number(size) > 0)) return { ok: false, headline: 'That amount is too small', detail: `For ${coin}` }
    const price = formatPrice(buying ? mid * (1 + SLIPPAGE) : mid * (1 - SLIPPAGE), szDecimals, 'spot')
    const exchange = agentExchange(mode, input.agentKey)
    let statuses: Status[]
    try {
      const response = await exchange.order({
        orders: [{ a: asset, b: buying, p: price, s: size, r: false, t: { limit: { tif: 'Ioc' } } }],
        grouping: 'na',
      })
      statuses = response.response.data.statuses as Status[]
    } catch (error) {
      const partial = statusesOf(error)
      if (!partial) throw error
      statuses = partial
    }
    const status = statuses[0]
    if (status && typeof status === 'object' && 'filled' in status) {
      const filled = Number(status.filled.totalSz)
      const avg = Number(status.filled.avgPx)
      return {
        ok: true,
        headline: `${buying ? 'Bought' : 'Sold'} ${formatQty(filled)} ${coin}`,
        detail: `at $${formatUsdPrice(avg)} · $${(filled * avg).toFixed(2)}`,
        size: filled,
        fillPrice: avg,
        venueRef: String(status.filled.oid),
      }
    }
    const message =
      status && typeof status === 'object' && 'error' in status ? status.error : 'Nothing filled'
    return { ok: false, headline: plain(message), detail: 'Nothing was swapped' }
  } catch (error) {
    return { ok: false, headline: plain(error instanceof Error ? error.message : String(error)) }
  }
}

/** Hyperliquid's name for USDC in transfers: "USDC:<token id>" (the id differs on Testnet). */
async function usdcToken(mode: Mode): Promise<string | null> {
  const meta = await info[mode].spotMeta()
  const usdc = meta.tokens.find((t) => t.name === HL_QUOTE)
  return usdc ? `${usdc.name}:${usdc.tokenId}` : null
}

export async function transferHyperliquid(input: {
  mode: Mode
  agentKey: `0x${string}`
  /** The account's own address: the only place the money may go. */
  principal: `0x${string}`
  order: TransferOrder
}): Promise<ActionResult> {
  const { mode, order } = input
  try {
    const token = await usdcToken(mode)
    if (!token) return { ok: false, headline: 'USDC isn’t listed here right now' }
    const exchange = agentExchange(mode, input.agentKey)
    await exchange.agentSendAsset({
      destination: input.principal,
      sourceDex: order.to === 'spot' ? '' : 'spot',
      destinationDex: order.to === 'spot' ? 'spot' : '',
      token,
      amount: order.amountUsd.toFixed(2),
    })
    return {
      ok: true,
      headline: `Moved $${order.amountUsd.toFixed(2)} to ${order.to}`,
      detail: order.to === 'spot' ? 'From perps, on your account' : 'From spot, on your account',
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/insufficient|not enough/i.test(message))
      return { ok: false, headline: `Not enough USDC in ${order.to === 'spot' ? 'perps' : 'spot'}` }
    // Unified accounts keep one USDC balance that backs spot and perps alike.
    if (/unified|disabled|abstraction/i.test(message))
      return { ok: false, headline: 'Nothing to move here', detail: 'This account shares one balance' }
    return { ok: false, headline: plain(message), detail: 'Nothing moved' }
  }
}
