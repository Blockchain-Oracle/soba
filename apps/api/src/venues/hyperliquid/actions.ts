import { HyperliquidError } from '@nktkas/hyperliquid'
import { formatPrice, formatSize } from '@nktkas/hyperliquid/utils'
import { type Mode, PRESETS } from '@soba/core'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import type { ActionResult, Position, VenueAction } from '../types'
import { agentExchange, converter, info } from './clients'
import type { StopOrder } from './normalize'

/**
 * Hyperliquid actions, signed with the user's approved agent key. The agent
 * can trade but cannot withdraw (withdrawals are user-signed actions only).
 * Market-style orders are IOC limits with a small price buffer, as the SDK
 * docs recommend; prices and sizes go through the SDK's tick/lot formatters.
 */

export async function fetchStops(mode: Mode, user: string): Promise<StopOrder[]> {
  const orders = await info[mode].frontendOpenOrders({ user: user as `0x${string}` })
  return orders
    .filter((o) => o.isTrigger && o.reduceOnly && o.orderType.startsWith('Stop'))
    .map((o) => ({ coin: o.coin, triggerPx: Number(o.triggerPx), oid: o.oid }))
}

export async function executeHyperliquid(input: {
  mode: Mode
  user: string
  agentKey: `0x${string}`
  action: VenueAction
  position: Position
}): Promise<ActionResult> {
  const { mode, action, position } = input
  const conv = await converter(mode, position.instrument)
  const asset = conv.getAssetId(position.instrument)
  const szDecimals = conv.getSzDecimals(position.instrument)
  if (asset === undefined || szDecimals === undefined) {
    return { ok: false, headline: `${position.symbol} isn't tradable right now` }
  }
  const exchange = agentExchange(mode, input.agentKey)
  const closingIsBuy = position.side === 'short'

  try {
    switch (action.kind) {
      case 'close': {
        const fraction = action.percent / 100
        const buffer = closingIsBuy ? 1 + PRESETS.marketSlippage : 1 - PRESETS.marketSlippage
        // A reduce-only order with size "0" closes the whole position (SDK docs).
        const size = fraction >= 1 ? '0' : formatSize(position.size * fraction, szDecimals)
        const res = await exchange.order({
          orders: [
            {
              a: asset,
              b: closingIsBuy,
              p: formatPrice(position.markPrice * buffer, szDecimals),
              s: size,
              r: true,
              t: { limit: { tif: 'Ioc' } },
            },
          ],
          grouping: 'na',
        })
        const status = res.response.data.statuses[0]
        if (typeof status === 'object' && 'filled' in status) {
          const filled = Number(status.filled.totalSz)
          return {
            ok: true,
            headline: `Closed ${formatQty(filled)} ${position.symbol}`,
            detail: `at ${formatUsdPrice(Number(status.filled.avgPx))}`,
            venueRef: String(status.filled.oid),
          }
        }
        return { ok: false, headline: 'Not filled', detail: 'No liquidity at that price. Nothing changed.' }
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

      case 'stop': {
        const away = action.distancePct / 100
        const trigger =
          position.side === 'long' ? position.markPrice * (1 - away) : position.markPrice * (1 + away)
        const limit = closingIsBuy
          ? trigger * (1 + PRESETS.marketSlippage)
          : trigger * (1 - PRESETS.marketSlippage)
        const res = await exchange.order({
          orders: [
            {
              a: asset,
              b: closingIsBuy,
              p: formatPrice(limit, szDecimals),
              s: formatSize(position.size, szDecimals),
              r: true,
              t: { trigger: { isMarket: true, triggerPx: formatPrice(trigger, szDecimals), tpsl: 'sl' } },
            },
          ],
          grouping: 'positionTpsl',
        })
        const status = res.response.data.statuses[0]
        return {
          ok: true,
          headline: `Stop set at ${formatUsdPrice(trigger)}`,
          detail: position.symbol,
          venueRef:
            typeof status === 'object' && 'resting' in status ? String(status.resting.oid) : undefined,
        }
      }

      case 'clearStop': {
        const stops = (await fetchStops(mode, input.user)).filter((s) => s.coin === position.instrument)
        if (stops.length === 0) return { ok: true, headline: 'No stop to clear', detail: position.symbol }
        await exchange.cancel({ cancels: stops.map((s) => ({ a: asset, o: s.oid })) })
        return { ok: true, headline: 'Stop cleared', detail: position.symbol }
      }
    }
  } catch (error) {
    const message = error instanceof HyperliquidError ? error.message : String(error)
    return { ok: false, headline: 'Hyperliquid said no', detail: message.slice(0, 80) }
  }
}
