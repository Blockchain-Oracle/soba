import { type Mode, VENUES } from '@soba/core'
import type { Exchange, Order } from 'ccxt'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import type { ActionResult, FoundOrder, VenueOrder } from '../types'
import { friendlyFailure } from './actions'
import type { CexVenue } from './exchange'

type Raw = Record<string, unknown>

const num = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null
}

/** What a cancel needs that the shared order shape doesn't carry: its market and the endpoint holding it. */
export interface CexOrderRef {
  ccxtSymbol: string
  trigger: boolean
}

/**
 * Every order waiting on the account's USDT perpetuals, regular and trigger.
 * Exchanges keep trigger orders apart (Binance's algo orders, Bybit's
 * conditional orders, OKX's algo orders by type), so each kind is its own
 * read. No symbol is passed: one read covers every market, which Binance
 * weighs 40× a single market's, so callers read this less often than positions.
 */
export async function fetchCexOrders(
  exchange: Exchange,
  venue: CexVenue,
): Promise<{ order: Order; trigger: boolean }[]> {
  // CCXT asks for an explicit opt-in before Binance's all-markets read.
  exchange.options.fetchOpenOrders = { ...(exchange.options.fetchOpenOrders ?? {}), warnWithoutSymbol: false }
  exchange.options.warnOnFetchOpenOrdersWithoutSymbol = false
  const read = (params: Raw) => exchange.fetchOpenOrders(undefined, undefined, undefined, params)
  const triggerReads: Raw[] =
    venue === 'okx'
      ? [{ ordType: 'trigger' }, { ordType: 'conditional' }, { ordType: 'oco' }]
      : [{ trigger: true }]
  const [regular, ...triggers] = await Promise.all([read({}), ...triggerReads.map(read)])
  const out = new Map<string, { order: Order; trigger: boolean }>()
  for (const order of regular ?? []) if (order.id) out.set(order.id, { order, trigger: false })
  // Bybit's plain read can include conditional orders; the trigger read wins.
  for (const list of triggers)
    for (const order of list) if (order.id) out.set(order.id, { order, trigger: true })
  return [...out.values()]
}

/**
 * Limit, stop or target, the way the position card and the order list mean it.
 * A trigger that names itself (Bybit's StopLoss / TakeProfit, Binance's
 * TAKE_PROFIT types, OKX's sl / tp prices) is that; a plain reduce-only
 * trigger is a stop when it closes at a loss (a sell below the price, a buy
 * above it) and a target otherwise; any other trigger is a stop entry.
 */
export function orderKind(
  o: {
    trigger: boolean
    triggerPrice: number | null
    stopLossPrice: number | null
    takeProfitPrice: number | null
    reduceOnly: boolean
    side: 'buy' | 'sell'
    hint: string
  },
  mark: number | null,
): VenueOrder['kind'] {
  if (!o.trigger) return 'limit'
  const hint = o.hint.toLowerCase()
  if (/take_?profit|takeprofit/.test(hint)) return 'target'
  if (/stop_?loss|stoploss/.test(hint)) return 'stop'
  if (o.takeProfitPrice !== null && o.stopLossPrice === null) return 'target'
  if (o.stopLossPrice !== null && o.takeProfitPrice === null) return 'stop'
  const px = o.triggerPrice ?? o.stopLossPrice ?? o.takeProfitPrice
  if (!o.reduceOnly || mark === null || px === null) return 'stop'
  return (o.side === 'sell') === px < mark ? 'stop' : 'target'
}

/** One exchange order in Sōba's shape, with the reference a cancel needs. */
export function toVenueOrder(
  row: { order: Order; trigger: boolean },
  ctx: {
    connectionId: string
    venue: CexVenue
    mode: Mode
    exchange: Exchange
    markOf: (ccxtSymbol: string) => number | null
  },
): { order: VenueOrder; ref: CexOrderRef } | null {
  const { order } = row
  const market = order.symbol ? ctx.exchange.markets?.[order.symbol] : undefined
  if (!order.id || !market?.swap || !market.linear) return null
  const info = (order.info ?? {}) as Raw
  const triggerPrice = num(order.triggerPrice) ?? num(order.stopPrice)
  const stopLossPrice = num(order.stopLossPrice)
  const takeProfitPrice = num(order.takeProfitPrice)
  const trigger = row.trigger || triggerPrice !== null
  const side = order.side === 'sell' ? 'sell' : 'buy'
  const reduceOnly = order.reduceOnly === true || info.closePosition === true || info.closePosition === 'true'
  const kind = orderKind(
    {
      trigger,
      triggerPrice,
      stopLossPrice,
      takeProfitPrice,
      reduceOnly,
      side,
      hint: `${order.type ?? ''} ${String(info.stopOrderType ?? '')} ${String(info.orderType ?? '')}`,
    },
    ctx.markOf(market.symbol),
  )
  const remaining = Number(order.remaining)
  const amount = num(order.amount)
  const filled = Number(order.filled)
  const contracts =
    order.remaining !== undefined && Number.isFinite(remaining) && remaining >= 0
      ? remaining
      : amount !== null && order.filled !== undefined && Number.isFinite(filled) && filled >= 0
        ? Math.max(0, amount - filled)
        : 0
  const executionType = `${order.type ?? ''} ${String(info.orderType ?? '')} ${String(info.type ?? '')}`
  const isMarket = /market/i.test(executionType)
  const isLimitPriced = !isMarket && (/limit/i.test(executionType) || num(order.price) !== null)
  return {
    order: {
      connectionId: ctx.connectionId,
      venue: ctx.venue,
      mode: ctx.mode,
      orderId: order.id,
      symbol: market.base,
      instrument: market.symbol,
      side,
      kind,
      price: isLimitPriced ? num(order.price) : null,
      triggerPrice: trigger ? (triggerPrice ?? stopLossPrice ?? takeProfitPrice) : null,
      ...(trigger
        ? {
            triggerExecution: isMarket
              ? ('market' as const)
              : isLimitPriced
                ? ('limit' as const)
                : ('unknown' as const),
          }
        : {}),
      size: contracts * (market.contractSize ?? 1),
      closesPosition: info.closePosition === true || info.closePosition === 'true',
      reduceOnly,
      placedAt: order.timestamp ?? Date.now(),
    },
    ref: { ccxtSymbol: market.symbol, trigger },
  }
}

/**
 * Cancel one waiting order. Binance and OKX hold triggers behind their algo
 * endpoints (CCXT's `trigger: true`); Bybit cancels any order by id, except a
 * position's own stop or target (set as a "trading stop"), which is cleared
 * on the position instead.
 */
export async function cancelCexOrder(input: {
  exchange: Exchange
  venue: CexVenue
  order: VenueOrder
  ref: CexOrderRef
  hedgeMode: boolean
}): Promise<ActionResult> {
  const { exchange, venue, order, ref } = input
  const what = `${order.kind === 'target' ? 'Target' : order.kind === 'stop' ? 'Stop' : 'Limit'} ${order.side} ${order.size ? `${formatQty(order.size)} ` : ''}${order.symbol}`
  const at = order.triggerPrice ?? order.price
  const done: ActionResult = {
    ok: true,
    headline: 'Order cancelled',
    detail: at ? `${what} at ${formatUsdPrice(at)}` : what,
  }
  try {
    await exchange.cancelOrder(
      order.orderId,
      ref.ccxtSymbol,
      ref.trigger && venue !== 'bybit' ? { trigger: true } : {},
    )
    return done
  } catch (error) {
    if (venue === 'bybit' && order.reduceOnly && order.kind !== 'limit') {
      try {
        const market = exchange.market(ref.ccxtSymbol)
        // The side this stop or target protects: a sell closes a long.
        const protects = order.side === 'sell' ? 'long' : 'short'
        const raw = exchange as unknown as { privatePostV5PositionTradingStop: (p: Raw) => Promise<unknown> }
        await raw.privatePostV5PositionTradingStop({
          category: 'linear',
          symbol: market.id,
          tpslMode: 'Full',
          ...(order.kind === 'stop' ? { stopLoss: '0' } : { takeProfit: '0' }),
          positionIdx: input.hedgeMode ? (protects === 'long' ? 1 : 2) : 0,
        })
        return done
      } catch {
        // Fall through to the first error: it says what the exchange objected to.
      }
    }
    return friendlyFailure(error, VENUES[venue].name)
  }
}

/**
 * One of Sōba's orders by its own id, after a send got no answer: its open
 * and recent closed orders on that market, matched by `clientOrderId` (CCXT
 * maps it to Binance's `newClientOrderId`, Bybit's `orderLinkId` and OKX's
 * `clOrdId`). Filled amounts come back in the coin, not in contracts.
 */
export async function findCexOrder(
  exchange: Exchange,
  clientId: string,
  symbol: string,
  since: number,
): Promise<FoundOrder> {
  const [open, closed] = await Promise.all([
    exchange.fetchOpenOrders(symbol),
    exchange.fetchClosedOrders(symbol, since - 60_000),
  ])
  const order = [...open, ...closed].find((o) => o.clientOrderId === clientId)
  if (!order) return { status: 'missing' }
  const filled = (order.filled ?? 0) * (exchange.market(symbol).contractSize ?? 1)
  switch (order.status) {
    case 'open':
      return { status: 'open', filled }
    case 'closed':
      return { status: 'filled', filled }
    case 'rejected':
      return { status: 'rejected', filled }
    default:
      return { status: 'cancelled', filled }
  }
}
