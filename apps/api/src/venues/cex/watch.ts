import type { Mode } from '@soba/core'
import { type Exchange, NetworkError } from 'ccxt'
import type { Fill, VenueWatch, WatchEvents } from '../types'
import { fetchAccountValue, fetchNativePositions, fetchStops } from './account'
import { executeCex } from './actions'
import { type CexCredentials, type CexVenue, type OkxRegion, userClient } from './exchange'
import { markFeed } from './marks'
import { fromCcxt, type NativePosition, positionKey, type StopInfo, toPosition } from './normalize'
import { openCex, perpSymbol } from './open'

/** Full REST re-read: catches anything a stream missed and refreshes stops and equity. */
const RECONCILE_MS = 20_000
const MAX_BACKOFF_MS = 30_000

/**
 * Streams one exchange account. Order of events:
 *  1. REST read of positions, stops and equity so the first card appears at once.
 *  2. The exchange's private position stream (watchPositions) for opens and closes.
 *  3. The shared public mark-price feed for live PnL and liquidation distance.
 *  4. A REST reconcile every 20 s, and right after every action.
 */
export function watchCex(
  conn: { id: string; venue: CexVenue; mode: Mode; okxRegion?: OkxRegion; hedgeMode?: boolean },
  creds: CexCredentials,
  events: WatchEvents,
): VenueWatch {
  const { onSnapshot, onError } = events
  const positions = new Map<string, NativePosition>()
  let stops: StopInfo[] = []
  let account: { valueUsd: number | null; freeUsd: number | null } = { valueUsd: null, freeUsd: null }
  let exchange: Exchange | null = null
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
      accountValueUsd: account.valueUsd,
      freeUsd: account.freeUsd,
      positions: [...positions.values()].map((n) =>
        toPosition(n, {
          connectionId: conn.id,
          venue: conn.venue,
          mode: conn.mode,
          mark: feed.price(n.ccxtSymbol),
          stops,
          asOf,
        }),
      ),
      asOf,
    })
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

  const reconcile = async () => {
    if (!exchange || stopped) return
    try {
      const fresh = await fetchNativePositions(exchange, conn.venue)
      positions.clear()
      for (const p of fresh) positions.set(positionKey(p.ccxtSymbol, p.side), p)
      const [nextStops, nextAccount] = await Promise.all([
        fetchStops(exchange, conn.venue, fresh),
        fetchAccountValue(exchange, conn.venue),
      ])
      stops = nextStops
      account = nextAccount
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
                changed = true
              }
            }
            continue
          }
          positions.set(positionKey(native.ccxtSymbol, native.side), native)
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
            side: trade.side === 'sell' ? 'sell' : 'buy',
            size: trade.amount,
            price: trade.price,
            valueUsd: trade.cost ?? trade.amount * trade.price,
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
    },
    refresh: reconcile,
    execute: async (action, position) => {
      if (!exchange || !ready)
        return { ok: false, headline: 'Still connecting', detail: 'Try again in a moment' }
      const native = positions.get(positionKey(action.instrument, action.side))
      if (!native) return { ok: false, headline: 'Position not found', detail: 'It may have closed' }
      return executeCex({ venue: conn.venue, exchange, action, native, position, stops })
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
      if (result.ok) void reconcile()
      return result
    },
    lists: (symbol) => {
      if (!exchange?.markets) return undefined
      return Boolean(exchange.markets[perpSymbol(symbol)])
    },
  }
}

function describe(error: unknown): string {
  if (error instanceof NetworkError) return 'Network trouble reaching the exchange'
  return String(error instanceof Error ? error.message : error).slice(0, 120)
}
