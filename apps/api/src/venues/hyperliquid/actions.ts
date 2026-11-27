import { HyperliquidError } from '@nktkas/hyperliquid'
import { formatPrice, formatSize } from '@nktkas/hyperliquid/utils'
import { type Mode, PRESETS } from '@soba/core'
import { sameQty } from '@soba/glass-format'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import { noAnswer } from '../../money/transport'
import { venueClientId } from '../client-id'
import type { ActionResult, Position, VenueAction, VenueOrder } from '../types'
import { agentExchange, converter, info } from './clients'
import { plain } from './open'
import { fetchOpenOrders, twapIdOf } from './orders'

/**
 * Hyperliquid actions, signed with the user's approved agent key. The agent
 * can trade but cannot withdraw (withdrawals are user-signed actions only).
 * Market-style orders are IOC limits with a small price buffer, as the SDK
 * docs recommend; prices and sizes go through the SDK's tick/lot formatters.
 */

/** Hyperliquid's refusal in the same plain words as opening ("Sōba isn’t approved on this wallet"). */
function failure(error: unknown): ActionResult {
  if (noAnswer(error)) return { ok: false, unknown: true, headline: 'No answer from Hyperliquid' }
  const message = error instanceof HyperliquidError ? error.message : String(error)
  return { ok: false, outcome: 'rejected', headline: 'Order rejected', detail: plain(message).slice(0, 80) }
}

/** Cancel one waiting order: a limit, a stop, a target, or a running TWAP. */
export async function cancelHyperliquid(input: {
  mode: Mode
  agentKey: `0x${string}`
  order: VenueOrder
}): Promise<ActionResult> {
  const { mode, order } = input
  const conv = await converter(mode, order.instrument)
  const asset = conv.getAssetId(order.instrument)
  if (asset === undefined) return { ok: false, headline: `${order.symbol} isn't tradable right now` }
  const exchange = agentExchange(mode, input.agentKey)
  const what =
    order.kind === 'twap'
      ? 'TWAP'
      : order.kind === 'stop'
        ? 'Stop'
        : order.kind === 'target'
          ? 'Target'
          : `Limit ${order.side}`
  try {
    const twapId = twapIdOf(order.orderId)
    if (twapId !== null) await exchange.twapCancel({ a: asset, t: twapId })
    else await exchange.cancel({ cancels: [{ a: asset, o: Number(order.orderId) }] })
    const at = order.triggerPrice ?? order.price
    return {
      ok: true,
      headline: `${what} cancelled`,
      detail: `${formatQty(order.size)} ${order.symbol}${at ? ` at ${formatUsdPrice(at)}` : ''}`,
      venueRef: order.orderId,
    }
  } catch (error) {
    return failure(error)
  }
}

export async function executeHyperliquid(input: {
  mode: Mode
  user: string
  agentKey: `0x${string}`
  action: VenueAction
  position: Position
  clientRef?: string
}): Promise<ActionResult> {
  const { mode, action, position } = input
  const cloid = input.clientRef ? (venueClientId('hyperliquid', input.clientRef) as `0x${string}`) : undefined
  const conv = await converter(mode, position.instrument)
  const asset = conv.getAssetId(position.instrument)
  const szDecimals = conv.getSzDecimals(position.instrument)
  if (asset === undefined || szDecimals === undefined) {
    return { ok: false, headline: `${position.symbol} isn't tradable right now` }
  }
  const exchange = agentExchange(mode, input.agentKey)
  const closingIsBuy = position.side === 'short'
  const worst = (px: number) =>
    formatPrice(px * (closingIsBuy ? 1 + PRESETS.marketSlippage : 1 - PRESETS.marketSlippage), szDecimals)

  try {
    switch (action.kind) {
      case 'close': {
        const fraction = action.percent / 100
        // A reduce-only order with size "0" closes the whole position (SDK docs); a part closes
        // exactly the reviewed size when there is one.
        const size = fraction >= 1 ? '0' : formatSize(action.size ?? position.size * fraction, szDecimals)
        const res = await exchange.order({
          orders: [
            {
              a: asset,
              b: closingIsBuy,
              p: worst(position.markPrice),
              s: size,
              r: true,
              t: { limit: { tif: 'Ioc' } },
              ...(cloid ? { c: cloid } : {}),
            },
          ],
          grouping: 'na',
        })
        const status = res.response.data.statuses[0]
        if (typeof status === 'object' && 'filled' in status) {
          const filled = Number(status.filled.totalSz)
          // An immediate-or-cancel order can fill only part of what was asked: say so.
          const asked = fraction >= 1 ? position.size : Number(size)
          return {
            ok: true,
            headline: `Closed ${formatQty(filled)} ${position.symbol}`,
            detail: `at ${formatUsdPrice(Number(status.filled.avgPx))}`,
            venueRef: String(status.filled.oid),
            filled,
            avgPrice: Number(status.filled.avgPx),
            // Anything short of the asked size, at the venue's precision, is a partial fill.
            ...(filled < asked && !sameQty(filled, asked) ? { outcome: 'partial' as const } : {}),
          }
        }
        return {
          ok: false,
          outcome: 'rejected',
          headline: 'Order rejected',
          detail: 'No fill at that price. Nothing changed.',
        }
      }

      case 'margin': {
        if (position.marginMode !== 'isolated') {
          return { ok: false, headline: 'Cross margin', detail: 'Margin is shared across the account' }
        }
        await exchange.updateIsolatedMargin({
          asset,
          isBuy: position.side === 'long',
          ntli: Math.round(action.deltaUsd * 1e6),
        })
        const verb = action.deltaUsd >= 0 ? 'Added' : 'Removed'
        return { ok: true, headline: `${verb} $${Math.abs(action.deltaUsd)} margin`, detail: position.symbol }
      }

      case 'stop':
      case 'target': {
        // A stop sits against the position, a target in its favour; both close the whole position.
        const away = action.distancePct / 100
        const against = action.kind === 'stop'
        const below = (position.side === 'long') === against
        // The reviewed trigger when there is one; else worked out from the mark now.
        const trigger = action.price ?? position.markPrice * (below ? 1 - away : 1 + away)
        // A move: the old one goes only after the new one is placed, so the position is never bare.
        const had = against ? position.stopPrice : position.takeProfitPrice
        const old =
          had === null
            ? []
            : (
                await fetchOpenOrders(mode, input.user, position.connectionId).then((o) =>
                  against ? o.stops : o.targets,
                )
              ).filter((o) => o.coin === position.instrument)
        const res = await exchange.order({
          orders: [
            {
              a: asset,
              b: closingIsBuy,
              p: worst(trigger),
              s: formatSize(action.size ?? position.size, szDecimals),
              r: true,
              t: {
                trigger: {
                  isMarket: true,
                  triggerPx: formatPrice(trigger, szDecimals),
                  tpsl: against ? 'sl' : 'tp',
                },
              },
            },
          ],
          grouping: 'positionTpsl',
        })
        const status = res.response.data.statuses[0]
        if (old.length) await exchange.cancel({ cancels: old.map((o) => ({ a: asset, o: o.oid })) })
        return {
          ok: true,
          headline: `${against ? 'Stop' : 'Target'} ${had === null ? 'set' : 'moved'} to ${formatUsdPrice(trigger)}`,
          detail: position.symbol,
          venueRef:
            typeof status === 'object' && 'resting' in status ? String(status.resting.oid) : undefined,
        }
      }

      case 'clearStop':
      case 'clearTarget': {
        const open = await fetchOpenOrders(mode, input.user, position.connectionId)
        const isStop = action.kind === 'clearStop'
        const all = (isStop ? open.stops : open.targets).filter((o) => o.coin === position.instrument)
        // Only the reviewed one (by its trigger), never whatever else sits there now.
        const mine =
          action.price === undefined
            ? all
            : all.filter((o) => Math.abs(o.triggerPx - action.price!) <= Math.abs(action.price!) * 1e-6)
        const name = isStop ? 'stop' : 'target'
        if (action.price !== undefined && mine.length === 0 && all.length > 0)
          return { ok: false, headline: 'Not sent', detail: `That ${name} changed: review it again` }
        if (mine.length === 0) return { ok: true, headline: `No ${name} to clear`, detail: position.symbol }
        await exchange.cancel({ cancels: mine.map((o) => ({ a: asset, o: o.oid })) })
        return { ok: true, headline: `${isStop ? 'Stop' : 'Target'} cleared`, detail: position.symbol }
      }

      case 'leverage': {
        // Raising leverage on an open position is allowed (margining docs); the coin's cap still holds.
        const meta = await info[mode].meta()
        const max = meta.universe.find((u) => u.name === position.instrument)?.maxLeverage ?? action.leverage
        const leverage = Math.min(action.leverage, max)
        await exchange.updateLeverage({ asset, isCross: position.marginMode === 'cross', leverage })
        return {
          ok: true,
          headline: `Leverage ${Math.round(position.leverage)}x to ${leverage}x`,
          detail: `${position.symbol} ${position.side} · ${position.marginMode}${
            leverage < action.leverage ? ` · ${max}x is the most` : ''
          }`,
        }
      }
    }
  } catch (error) {
    return failure(error)
  }
}
