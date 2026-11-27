import type { FrontendOpenOrdersResponse, TwapHistoryResponse } from '@nktkas/hyperliquid/api/info'
import type { Mode } from '@soba/core'
import { venueClientId } from '../client-id'
import type { FoundOrder, VenueOrder } from '../types'
import { info } from './clients'

/**
 * Hyperliquid's waiting orders in Sōba's shape. `frontendOpenOrders` (or the
 * `openOrders` stream, the same rows) lists limits and triggers; running TWAPs
 * live apart, in `twapHistory`, and are read only while one is working.
 */

/** A stop or take-profit trigger on a position, as the position card shows it. */
export interface TriggerOrder {
  coin: string
  triggerPx: number
  oid: number
}

export interface OpenOrders {
  stops: TriggerOrder[]
  targets: TriggerOrder[]
  orders: VenueOrder[]
}

const EMPTY: OpenOrders = { stops: [], targets: [], orders: [] }

/** Sort open orders into stops, targets and the full list (REST read or the openOrders stream). */
export function ordersFrom(
  rows: FrontendOpenOrdersResponse,
  ctx: { connectionId: string; mode: Mode },
): OpenOrders {
  if (rows.length === 0) return EMPTY
  const stops: TriggerOrder[] = []
  const targets: TriggerOrder[] = []
  const orders: VenueOrder[] = []
  for (const o of rows) {
    const isStop = o.isTrigger && o.orderType.startsWith('Stop')
    const isTarget = o.isTrigger && o.orderType.startsWith('Take Profit')
    // Reduce-only triggers are a position's stop or target (what its card shows).
    if (isStop && o.reduceOnly) stops.push({ coin: o.coin, triggerPx: Number(o.triggerPx), oid: o.oid })
    if (isTarget && o.reduceOnly) targets.push({ coin: o.coin, triggerPx: Number(o.triggerPx), oid: o.oid })
    const limitPx = Number(o.limitPx)
    orders.push({
      connectionId: ctx.connectionId,
      venue: 'hyperliquid',
      mode: ctx.mode,
      orderId: String(o.oid),
      symbol: o.coin,
      instrument: o.coin,
      side: o.side === 'B' ? 'buy' : 'sell',
      kind: isStop ? 'stop' : isTarget ? 'target' : 'limit',
      // A market trigger's limit is only its worst price; show none.
      price: o.isTrigger && o.orderType.endsWith('Market') ? null : limitPx > 0 ? limitPx : null,
      triggerPrice: o.isTrigger ? Number(o.triggerPx) : null,
      ...(o.isTrigger
        ? {
            triggerExecution: o.orderType.endsWith('Market')
              ? ('market' as const)
              : o.orderType.endsWith('Limit')
                ? ('limit' as const)
                : ('unknown' as const),
          }
        : {}),
      // "0" on a position TP/SL means "the whole position".
      size: Number(o.sz),
      closesPosition: o.isPositionTpsl && Number(o.sz) === 0,
      reduceOnly: o.reduceOnly,
      placedAt: o.timestamp,
    })
  }
  return { stops, targets, orders }
}

/** TWAP id → order: only the ones still working ("activated" or waiting for their trigger). */
export function twapsFrom(
  rows: TwapHistoryResponse,
  ctx: { connectionId: string; mode: Mode },
): VenueOrder[] {
  const latest = new Map<number, TwapHistoryResponse[number]>()
  for (const row of rows) {
    if (row.twapId === undefined) continue
    const seen = latest.get(row.twapId)
    if (!seen || row.time >= seen.time) latest.set(row.twapId, row)
  }
  return [...latest.entries()]
    .filter(([, row]) => row.status.status === 'activated' || row.status.status === 'waitingForTrigger')
    .map(([twapId, { state }]) => ({
      connectionId: ctx.connectionId,
      venue: 'hyperliquid' as const,
      mode: ctx.mode,
      orderId: `twap:${twapId}`,
      symbol: state.coin,
      instrument: state.coin,
      side: state.side === 'B' ? ('buy' as const) : ('sell' as const),
      kind: 'twap' as const,
      price: null,
      triggerPrice: null,
      size: Math.max(0, Number(state.sz) - Number(state.executedSz)),
      filled: Number(state.executedSz),
      minutes: state.minutes,
      reduceOnly: state.reduceOnly,
      placedAt: state.timestamp,
    }))
}

export async function fetchOpenOrders(mode: Mode, user: string, connectionId: string): Promise<OpenOrders> {
  return ordersFrom(await info[mode].frontendOpenOrders({ user: user as `0x${string}` }), {
    connectionId,
    mode,
  })
}

export async function fetchTwaps(mode: Mode, user: string, connectionId: string): Promise<VenueOrder[]> {
  return twapsFrom(await info[mode].twapHistory({ user: user as `0x${string}` }), { connectionId, mode })
}

/** A TWAP's id from its Sōba order id ("twap:123"), or null for a plain order. */
export function twapIdOf(orderId: string): number | null {
  const match = /^twap:(\d+)$/.exec(orderId)
  return match ? Number(match[1]) : null
}

/**
 * One of Sōba's orders by its own id (`cloid`), after a send got no answer:
 * open, filled, cancelled or rejected, and how much of it filled. An id
 * Hyperliquid has never seen is `missing`.
 */
export async function findHyperliquidOrder(mode: Mode, user: string, clientRef: string): Promise<FoundOrder> {
  const res = await info[mode].orderStatus({
    user: user as `0x${string}`,
    oid: venueClientId('hyperliquid', clientRef) as `0x${string}`,
  })
  if (res.status === 'unknownOid') return { status: 'missing' }
  const { order, status } = res.order
  const filled = Math.max(0, Number(order.origSz) - Number(order.sz))
  if (status === 'filled') return { status: 'filled', filled: Number(order.origSz) }
  if (status === 'open' || status === 'triggered') return { status: 'open', filled }
  if (status === 'rejected' || status.endsWith('Rejected')) return { status: 'rejected', filled }
  return { status: 'cancelled', filled }
}
