import type { Exchange, Order } from 'ccxt'
import type { CexVenue } from './exchange'
import { fromCcxt, type NativePosition, type StopInfo } from './normalize'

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
    for (const order of orders) {
      const trigger = num(order.stopLossPrice) ?? num(order.triggerPrice) ?? num(order.stopPrice)
      if (!trigger || !order.id) continue
      const info = order.info as Record<string, unknown>
      const declared = String(info.positionSide ?? info.posSide ?? '').toLowerCase()
      const protects: 'long' | 'short' =
        declared === 'long' || declared === 'short' ? declared : order.side === 'sell' ? 'long' : 'short'
      const position = held.find((p) => p.side === protects)
      if (!position) continue
      const isStop = protects === 'long' ? trigger < position.markPrice : trigger > position.markPrice
      if (isStop) stops.push({ ccxtSymbol: symbol, protects, triggerPrice: trigger, orderId: order.id })
    }
  }
  // Bybit keeps a position's stop on the position itself.
  for (const p of positions) {
    if (p.positionStop) {
      stops.push({ ccxtSymbol: p.ccxtSymbol, protects: p.side, triggerPrice: p.positionStop, orderId: null })
    }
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
