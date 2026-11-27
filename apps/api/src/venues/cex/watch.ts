import type { AppWallet, Holding, Mode, VenueOrder } from '@soba/core'
import { type Exchange, NetworkError } from 'ccxt'
import { observePrivateUse } from '../../connections/repo'
import { venueClientId } from '../client-id'
import type { Fill, VenueWatch, WatchEvents } from '../types'
import { fetchAccountValue, fetchNativePositions, fetchStops } from './account'
import { executeCex } from './actions'
import { type CexCredentials, type CexVenue, type OkxRegion, userClient } from './exchange'
import { moveFromFunding, topUpPractice } from './fund'
import { markFeed } from './marks'
import { fromCcxt, type NativePosition, positionKey, type StopInfo, toPosition } from './normalize'
import { openCex, perpSymbol } from './open'
import { type CexOrderRef, cancelCexOrder, fetchCexOrders, findCexOrder, toVenueOrder } from './orders'
import {
  CEX_QUOTE,
  canTransfer,
  depositAddressCex,
  fetchSpotHoldings,
  spotCoinsOf,
  spotHistoryCex,
  spotPrice,
  swapCex,
  transferCex,
} from './spot'

/** Full REST re-read: catches anything a stream missed and refreshes stops and equity. */
const RECONCILE_MS = 20_000
const MAX_BACKOFF_MS = 30_000
/** Spot holdings change only when the user trades them; read them less often. */
const SPOT_READ_MS = 60_000
/** Cash coins: what counts as money ready to trade with, in a wallet. */
const CASH = new Set(['USDT', 'USDC', 'FDUSD', 'USD'])
/** The app's own word for the wallet futures trade from. */
const TRADING_WALLET: Record<CexVenue, string> = {
  binance: 'futures',
  bybit: 'trading',
  okx: 'trading',
  coinbase: 'cash',
}
/**
 * Waiting orders, read across every market at once (Binance weighs that 40×
 * one market's read), so less often than positions, and right after any order
 * Sōba places or cancels.
 */
const ORDERS_READ_MS = 60_000

/**
 * Streams one exchange account. Order of events:
 *  1. REST read of positions, stops and equity so the first card appears at once.
 *  2. The exchange's private position stream (watchPositions) for opens and closes.
 *  3. The shared public mark-price feed for live PnL and liquidation distance.
 *  4. A REST reconcile every 20 s, and right after every action.
 */
export function watchCex(
  conn: {
    id: string
    credentialId?: string | null
    venue: CexVenue
    mode: Mode
    okxRegion?: OkxRegion
    hedgeMode?: boolean
    /** The key may trade spot (swaps, spot holdings). */
    spot?: boolean
    /** The key may move money between the account's own wallets. */
    transfer?: boolean
  },
  creds: CexCredentials,
  events: WatchEvents,
): VenueWatch {
  const { onSnapshot, onError } = events
  const positions = new Map<string, NativePosition>()
  const positionTimes = new Map<string, number>()
  let positionsAt = 0
  let positionVersion = 0
  let stops: StopInfo[] = []
  let account: { valueUsd: number | null; freeUsd: number | null } = { valueUsd: null, freeUsd: null }
  let exchange: Exchange | null = null
  // Spot: a second client on spot markets, only when the key may trade spot.
  let spotExchange: Exchange | null = null
  let holdings: Holding[] = []
  let spotReadAt = 0
  // Bybit's Funding wallet and OKX's funding account (Real): where a deposit lands first.
  let funding: AppWallet | null = null
  let fundingReadAt = 0
  let orders: VenueOrder[] = []
  const orderRefs = new Map<string, CexOrderRef>()
  let ordersReadAt = 0
  let orderReadVersion = 0
  let swappable: string[] | null = null
  let stopped = false
  let ready = false
  let unfollow: (() => void) | null = null
  let followed = ''
  const feed = markFeed(conn.venue, conn.mode)

  const emit = () => {
    if (stopped || !ready) return
    const asOf = Date.now()
    onSnapshot({
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      accountValueUsd: totalValue(),
      freeUsd: account.freeUsd,
      ...(spotExchange ? { holdings } : {}),
      wallets: wallets(),
      orders,
      ordersAt: ordersReadAt,
      ordersValidUntil: ordersReadAt + 2 * ORDERS_READ_MS,
      positionsAt,
      positions: [...positions.values()].map((n) => ({
        ...toPosition(n, {
          connectionId: conn.id,
          venue: conn.venue,
          mode: conn.mode,
          mark: feed.price(n.ccxtSymbol),
          stops,
          asOf,
        }),
        positionReadAt: positionTimes.get(positionKey(n.ccxtSymbol, n.side)) ?? 0,
      })),
      asOf,
    })
  }

  /**
   * Binance keeps spot and futures in separate wallets, so its total adds the
   * spot holdings; Bybit's Unified and OKX's trading balance already count them.
   */
  const totalValue = () => {
    if (conn.venue !== 'binance' || !spotExchange || account.valueUsd === null) return account.valueUsd
    return account.valueUsd + holdings.reduce((sum, h) => sum + h.valueUsd, 0)
  }

  /**
   * Where the cash is (money readiness, `36-`): free in the futures/trading
   * wallet, and cash elsewhere in the same account (Binance Spot; Bybit and
   * OKX funding) that a move would bring.
   */
  const wallets = () => {
    const free: AppWallet | null =
      account.freeUsd === null
        ? null
        : { name: TRADING_WALLET[conn.venue], usd: account.freeUsd, coin: 'USDT' }
    const elsewhere: AppWallet[] = []
    if (conn.venue === 'binance' && spotExchange) {
      const cash = holdings.filter((h) => CASH.has(h.asset.toUpperCase()))
      const usd = cash.reduce((sum, h) => sum + h.valueUsd, 0)
      const coin = [...cash].sort((a, b) => b.valueUsd - a.valueUsd)[0]?.asset ?? 'USDT'
      if (usd > 0) elsewhere.push({ name: 'spot', usd, coin })
    }
    if (funding && funding.usd > 0) elsewhere.push(funding)
    return {
      free,
      elsewhere,
      // Binance moves Spot ⇄ Futures; Bybit and OKX move Funding → trading. Real accounts, keys that may.
      canMove: canTransfer(conn.venue, conn.mode, conn.transfer === true) || fundingMoves,
    }
  }

  const fundingMoves =
    conn.mode === 'live' && conn.transfer === true && (conn.venue === 'bybit' || conn.venue === 'okx')

  const readFunding = async (force = false) => {
    // Bybit's and OKX's demo accounts have no funding wallet to read.
    if (!exchange || stopped || conn.mode !== 'live' || (conn.venue !== 'bybit' && conn.venue !== 'okx'))
      return
    if (!force && Date.now() - fundingReadAt < SPOT_READ_MS) return
    try {
      const balance = await exchange.fetchBalance({ type: 'funding' })
      const free = (balance.free ?? {}) as unknown as Record<string, number | undefined>
      const coins = [...CASH].map((coin) => ({ coin, usd: Number(free[coin] ?? 0) })).filter((c) => c.usd > 0)
      const usd = coins.reduce((sum, c) => sum + c.usd, 0)
      const coin = [...coins].sort((a, b) => b.usd - a.usd)[0]?.coin ?? 'USDT'
      funding = { name: 'Funding', usd, coin }
      fundingReadAt = Date.now()
    } catch (error) {
      // Bybit needs a key that may transfer to read Funding; without it there's nothing to show.
      console.warn(`[cex] ${conn.venue} ${conn.mode}: funding read failed (${describe(error)})`)
      fundingReadAt = Date.now()
    }
  }

  const readSpot = async (force = false) => {
    if (!spotExchange || stopped) return
    if (!force && Date.now() - spotReadAt < SPOT_READ_MS) return
    try {
      holdings = await fetchSpotHoldings(spotExchange, conn.venue)
      spotReadAt = Date.now()
    } catch (error) {
      console.warn(`[cex] ${conn.venue} ${conn.mode}: spot read failed (${describe(error)})`)
    }
  }

  const readOrders = async (force = false) => {
    if (!exchange || stopped) return
    if (!force && Date.now() - ordersReadAt < ORDERS_READ_MS) return
    const client = exchange
    const version = ++orderReadVersion
    const startedAt = Date.now()
    try {
      const rows = await fetchCexOrders(client, conn.venue)
      if (version !== orderReadVersion || stopped) return
      const next: VenueOrder[] = []
      orderRefs.clear()
      for (const row of rows) {
        const mapped = toVenueOrder(row, {
          connectionId: conn.id,
          venue: conn.venue,
          mode: conn.mode,
          exchange: client,
          markOf: (symbol) =>
            feed.price(symbol) ??
            [...positions.values()].find((p) => p.ccxtSymbol === symbol)?.markPrice ??
            null,
        })
        if (!mapped) continue
        next.push(mapped.order)
        orderRefs.set(mapped.order.orderId, mapped.ref)
      }
      orders = next.sort((a, b) => b.placedAt - a.placedAt)
      ordersReadAt = startedAt
    } catch (error) {
      if (version === orderReadVersion) ordersReadAt = 0
      console.warn(`[cex] ${conn.venue} ${conn.mode}: orders read failed (${describe(error)})`)
    }
  }

  /** Keep the mark-price subscription in step with the markets we hold. */
  const followMarks = () => {
    const symbols = [...new Set([...positions.values()].map((p) => p.ccxtSymbol))].sort()
    const key = symbols.join(',')
    if (key === followed) return
    unfollow?.()
    followed = key
    unfollow = symbols.length ? feed.follow(symbols, () => emit()) : null
  }

  let lastUseSaved = 0
  const reconcile = async () => {
    if (!exchange || stopped) return
    const version = ++positionVersion
    const startedAt = Date.now()
    try {
      const fresh = await fetchNativePositions(exchange, conn.venue)
      if (stopped) return
      const at = Date.now()
      events.onAuthenticated?.(at)
      if (conn.venue === 'okx' && conn.mode === 'live') {
        if (at - lastUseSaved >= 3_600_000) {
          lastUseSaved = at
          void observePrivateUse(conn.id, conn.credentialId ?? null, at).catch(() => {
            lastUseSaved = 0
          })
        }
      }
      if (version !== positionVersion || stopped) return
      positionsAt = startedAt
      positions.clear()
      positionTimes.clear()
      for (const p of fresh) {
        const key = positionKey(p.ccxtSymbol, p.side)
        positions.set(key, p)
        positionTimes.set(key, startedAt)
      }
      const [nextStops, nextAccount] = await Promise.all([
        fetchStops(exchange, conn.venue, fresh),
        fetchAccountValue(exchange, conn.venue),
      ])
      stops = nextStops
      account = nextAccount
      await Promise.all([readSpot(), readOrders(), readFunding()])
      ready = true
      followMarks()
      emit()
    } catch (error) {
      onError(describe(error))
    }
  }

  const streamPositions = async () => {
    let backoff = 1_000
    while (!stopped && exchange) {
      try {
        const updates = await exchange.watchPositions()
        positionVersion++
        backoff = 1_000
        let changed = false
        for (const update of updates) {
          if (!update.symbol) continue
          const market = exchange.markets?.[update.symbol]
          if (!market?.swap || !market.linear) continue
          const native = fromCcxt(update, market)
          // A closed position arrives with zero contracts and sometimes no side:
          // drop that market's entries (both sides only when the update can't say which).
          if (!native) {
            for (const key of [...positions.keys()]) {
              const sideOfUpdate = update.side === 'long' || update.side === 'short' ? update.side : null
              if (
                key.startsWith(`${update.symbol}#`) &&
                (!sideOfUpdate || key.endsWith(`#${sideOfUpdate}`))
              ) {
                positions.delete(key)
                positionTimes.delete(key)
                changed = true
              }
            }
            continue
          }
          positions.set(positionKey(native.ccxtSymbol, native.side), native)
          positionTimes.set(positionKey(native.ccxtSymbol, native.side), Date.now())
          changed = true
        }
        if (changed) {
          followMarks()
          emit()
        }
      } catch (error) {
        if (stopped) return
        onError(`Live updates paused: ${describe(error)}`)
        await new Promise((resolve) => setTimeout(resolve, backoff))
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS)
      }
    }
  }

  /**
   * Fills from anywhere (the exchange's app, a bot, Sōba), as they happen.
   * Not every exchange streams these in every mode; then Activity shows Sōba's
   * own orders only, and nothing else is affected.
   */
  const streamFills = async (onFill: (fill: Fill) => void) => {
    const seen = new Set<string>()
    let backoff = 1_000
    while (!stopped && exchange) {
      try {
        const trades = await exchange.watchMyTrades()
        backoff = 1_000
        for (const trade of trades) {
          const id = trade.id ?? `${trade.order}:${trade.timestamp}`
          if (seen.has(id) || !trade.symbol || !trade.amount || !trade.price) continue
          seen.add(id)
          const market = exchange.markets?.[trade.symbol]
          onFill({
            connectionId: conn.id,
            orderId: trade.order ?? null,
            fillId: id,
            market: market?.base ?? trade.symbol,
            instrument: trade.symbol,
            side: trade.side === 'sell' ? 'sell' : 'buy',
            size: trade.amount * (market?.contractSize ?? 1),
            price: trade.price,
            valueUsd: trade.cost ?? trade.amount * (market?.contractSize ?? 1) * trade.price,
            at: trade.timestamp ?? Date.now(),
          })
        }
      } catch (error) {
        if (stopped) return
        if (/not supported|NotSupported/i.test(String(error))) {
          console.warn(`[cex] ${conn.venue} ${conn.mode}: no fill stream (${describe(error)})`)
          return
        }
        await new Promise((resolve) => setTimeout(resolve, backoff))
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS)
      }
    }
  }

  void (async () => {
    try {
      exchange = await userClient(conn.venue, conn.mode, creds, conn.okxRegion)
      if (stopped) return
      if (conn.spot) {
        try {
          spotExchange = await userClient(conn.venue, conn.mode, creds, conn.okxRegion, 'spot')
          swappable = spotCoinsOf(spotExchange)
        } catch (error) {
          console.warn(`[cex] ${conn.venue} ${conn.mode}: no spot (${describe(error)})`)
        }
      }
      if (stopped) return
      await reconcile()
      void streamPositions()
      if (events.onFill) void streamFills(events.onFill)
    } catch (error) {
      onError(describe(error))
    }
  })()

  const timer = setInterval(() => void reconcile(), RECONCILE_MS)

  return {
    stop: () => {
      stopped = true
      clearInterval(timer)
      unfollow?.()
      void exchange?.close()
      void spotExchange?.close()
    },
    refresh: reconcile,
    findOrder: async (clientRef, symbol, since) =>
      exchange
        ? findCexOrder(exchange, venueClientId(conn.venue, clientRef), perpSymbol(symbol), since)
        : null,
    execute: async (action, position, send) => {
      if (!exchange || !ready)
        return { ok: false, headline: 'Still connecting', detail: 'Try again in a moment' }
      const native = positions.get(positionKey(action.instrument, action.side))
      if (!native) return { ok: false, headline: 'Position not found', detail: 'It may have closed' }
      const result = await executeCex({
        venue: conn.venue,
        exchange,
        action,
        native,
        position,
        stops,
        clientRef: send?.clientRef,
      })
      if (result.ok) ordersReadAt = 0
      return result
    },
    open: async (order) => {
      if (!exchange || !ready)
        return { ok: false, headline: 'Still connecting', detail: 'Try again in a moment' }
      const result = await openCex({
        venue: conn.venue,
        exchange,
        hedgeMode: conn.hedgeMode === true,
        order,
      })
      if (result.ok) {
        ordersReadAt = 0
        void reconcile()
      }
      return result
    },
    cancel: async (order) => {
      if (!exchange || !ready)
        return { ok: false, headline: 'Still connecting', detail: 'Try again in a moment' }
      const ref = orderRefs.get(order.orderId)
      if (!ref) return { ok: false, headline: 'That order is gone', detail: 'It filled or was cancelled' }
      const result = await cancelCexOrder({
        exchange,
        venue: conn.venue,
        order,
        ref,
        hedgeMode: conn.hedgeMode === true,
      })
      await readOrders(true)
      void reconcile()
      return result
    },
    lists: (symbol) => {
      if (!exchange?.markets) return undefined
      return Boolean(exchange.markets[perpSymbol(symbol)])
    },
    listed: () => {
      if (!exchange?.markets) return undefined
      const suffix = perpSymbol('')
      return Object.keys(exchange.markets)
        .filter((s) => s.endsWith(suffix) && s.length > suffix.length)
        .map((s) => s.slice(0, -suffix.length))
    },
    ...(conn.mode === 'test' && (conn.venue === 'bybit' || conn.venue === 'okx')
      ? {
          topUp: async () => {
            if (!exchange)
              return { ok: false, headline: `${conn.venue === 'bybit' ? 'Bybit' : 'OKX'} isn’t ready yet` }
            const result = await topUpPractice(exchange, conn.venue)
            if (result.ok) void reconcile()
            return result
          },
        }
      : {}),
    ...(fundingMoves
      ? {
          moveFromFunding: async (coin: string, amountUsd: number) => {
            if (!exchange) return { ok: false, headline: 'Not ready yet', detail: 'Try again in a moment' }
            const result = await moveFromFunding(exchange, conn.venue, coin, amountUsd)
            if (result.ok) {
              await readFunding(true)
              void reconcile()
            }
            return result
          },
        }
      : {}),
    minOrderUsd: (symbol, price) => {
      const market = exchange?.markets?.[perpSymbol(symbol)]
      if (!market) return null
      // Binance and Bybit state a minimum value; OKX a minimum size in contracts.
      const cost = market.limits?.cost?.min
      if (cost) return cost
      const amount = market.limits?.amount?.min
      return amount ? amount * (market.contractSize ?? 1) * price : null
    },
    ...(conn.spot
      ? {
          swap: async (order) => {
            if (!spotExchange)
              return { ok: false, headline: 'Spot isn’t ready yet', detail: 'Try again in a moment' }
            const result = await swapCex({ venue: conn.venue, exchange: spotExchange, order })
            if (result.ok) {
              await readSpot(true)
              void reconcile()
            }
            return result
          },
          swapCoins: () => swappable ?? undefined,
          quoteCoin: CEX_QUOTE,
          spotPrice: async (coin) => (spotExchange ? spotPrice(spotExchange, coin) : null),
          spotHistory: async (coin, range) => (spotExchange ? spotHistoryCex(spotExchange, coin, range) : []),
          depositAddress: async (coin, network) => {
            if (!spotExchange) return { error: 'Spot isn’t ready yet' }
            return depositAddressCex({ exchange: spotExchange, venue: conn.venue, coin, network })
          },
        }
      : {}),
    ...(canTransfer(conn.venue, conn.mode, conn.transfer === true)
      ? {
          transfer: async (order) => {
            if (!spotExchange)
              return { ok: false, headline: 'Spot isn’t ready yet', detail: 'Try again in a moment' }
            const result = await transferCex({
              venue: conn.venue,
              mode: conn.mode,
              exchange: spotExchange,
              order,
            })
            if (result.ok) {
              await readSpot(true)
              void reconcile()
            }
            return result
          },
        }
      : {}),
  }
}

function describe(error: unknown): string {
  if (error instanceof NetworkError) return 'Network trouble reaching the exchange'
  return String(error instanceof Error ? error.message : error).slice(0, 120)
}
