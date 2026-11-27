import type { Exchange, Order } from 'ccxt'
import type { CexVenue } from './exchange'
import { fromCcxt, type NativePosition, type StopInfo } from './normalize'

const truthy = (value: unknown) => value === true || value === 'true'

const num = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

/** Open USDT-margined perpetual positions, in native form. */
export async function fetchNativePositions(exchange: Exchange, venue: CexVenue): Promise<NativePosition[]> {
  const params = venue === 'okx' ? { instType: 'SWAP' } : {}
  const raw = await exchange.fetchPositions(undefined, params)
  const out: NativePosition[] = []
  for (const p of raw) {
    const market = p.symbol ? exchange.markets?.[p.symbol] : undefined
    // Only markets we loaded (linear swaps); anything else isn't ours to act on.
    if (!market?.swap || !market.linear) continue
    const native = fromCcxt(p, market)
    if (native) out.push(native)
  }
  return out
}

/**
 * Reduce-only trigger orders that would close a position at a loss: below the
 * mark for a long, above it for a short. Take-profits sit on the other side and
 * are ignored, so this works the same on every exchange without decoding
 * venue-specific order types.
 */
export async function fetchStops(
  exchange: Exchange,
  venue: CexVenue,
  positions: NativePosition[],
): Promise<StopInfo[]> {
  const symbols = [...new Set(positions.map((p) => p.ccxtSymbol))]
  const stops: StopInfo[] = []
  for (const symbol of symbols) {
    const orders: Order[] = []
    if (venue === 'okx') {
      orders.push(
        ...(await exchange.fetchOpenOrders(symbol, undefined, undefined, { ordType: 'conditional' })),
        ...(await exchange.fetchOpenOrders(symbol, undefined, undefined, { ordType: 'oco' })),
      )
    } else {
      orders.push(...(await exchange.fetchOpenOrders(symbol, undefined, undefined, { trigger: true })))
    }
    const held = positions.filter((p) => p.ccxtSymbol === symbol)
    const seen = new Set<string>()
    for (const order of orders) {
      const orderId = order.id
      // Read once, even when two of OKX's order lists both return it.
      if (!orderId || seen.has(orderId)) continue
      seen.add(orderId)
      const info = order.info as Record<string, unknown>
      // Bybit's stop and target on the position come from the position below, not again as orders.
      if (venue === 'bybit' && /^(TakeProfit|StopLoss)$/.test(String(info.stopOrderType ?? ''))) continue
      const declared = String(info.positionSide ?? info.posSide ?? '').toLowerCase()
      const hedged = declared === 'long' || declared === 'short'
      const protects: 'long' | 'short' = hedged ? declared : order.side === 'sell' ? 'long' : 'short'
      const position = held.find((p) => p.side === protects)
      if (!position) continue
      const stopPrice = num(order.stopLossPrice) || null
      const targetPrice = num(order.takeProfitPrice) || null
      // Only an order that closes this position is its stop or target: a trigger that opens or adds isn't.
      const closes =
        order.reduceOnly === true ||
        truthy(info.reduceOnly) ||
        truthy(info.closePosition) ||
        hedged ||
        stopPrice !== null ||
        targetPrice !== null
      if (order.side !== (protects === 'long' ? 'sell' : 'buy') || !closes) continue
      const leg = (kind: StopInfo['kind'], triggerPrice: number) =>
        stops.push({ ccxtSymbol: symbol, kind, protects, triggerPrice, orderId })
      // One order can hold both (OKX's OCO): each leg is recorded, sharing the order.
      if (stopPrice !== null || targetPrice !== null) {
        if (stopPrice !== null) leg('stop', stopPrice)
        if (targetPrice !== null) leg('target', targetPrice)
        continue
      }
      const trigger = num(order.triggerPrice) || num(order.stopPrice)
      if (!trigger) continue
      // On the losing side of the price it's a stop; on the winning side, a target.
      leg(
        (protects === 'long' ? trigger < position.markPrice : trigger > position.markPrice)
          ? 'stop'
          : 'target',
        trigger,
      )
    }
  }
  // Bybit keeps a position's stop and target on the position itself.
  for (const p of positions) {
    if (p.positionStop)
      stops.push({
        ccxtSymbol: p.ccxtSymbol,
        kind: 'stop',
        protects: p.side,
        triggerPrice: p.positionStop,
        orderId: null,
      })
    if (p.positionTarget)
      stops.push({
        ccxtSymbol: p.ccxtSymbol,
        kind: 'target',
        protects: p.side,
        triggerPrice: p.positionTarget,
        orderId: null,
      })
  }
  return stops
}

/** Futures account equity and free balance, in USD (USDT). */
export async function fetchAccountValue(
  exchange: Exchange,
  venue: CexVenue,
): Promise<{ valueUsd: number | null; freeUsd: number | null }> {
  const balance = await exchange.fetchBalance()
  const info = balance.info as Record<string, unknown>
  const fallbackTotal = num((balance.total as unknown as Record<string, unknown> | undefined)?.USDT)
  const fallbackFree = num((balance.free as unknown as Record<string, unknown> | undefined)?.USDT)
  switch (venue) {
    case 'binance':
      return {
        valueUsd: num(info.totalMarginBalance) ?? fallbackTotal,
        freeUsd: num(info.availableBalance) ?? fallbackFree,
      }
    case 'bybit': {
      const account = ((info.result as { list?: Record<string, unknown>[] } | undefined)?.list ?? [])[0]
      return {
        valueUsd: num(account?.totalEquity) ?? fallbackTotal,
        freeUsd: num(account?.totalAvailableBalance) ?? fallbackFree,
      }
    }
    case 'okx': {
      const account = ((info.data as Record<string, unknown>[] | undefined) ?? [])[0]
      return { valueUsd: num(account?.totalEq) ?? fallbackTotal, freeUsd: fallbackFree }
    }
    default:
      return { valueUsd: fallbackTotal, freeUsd: fallbackFree }
  }
}
