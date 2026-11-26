import type { Mode } from '@soba/core'
import type { VenueOrder, VenueWatch, WatchEvents } from '../types'
import { fetchOpenPositions, fetchRecentTrades, type PositionRow, toPrediction } from './data'
import { odds } from './odds'

/** Holdings change only when the user trades or a market resolves; odds stream live in between. */
const POSITIONS_REFRESH_MS = 60_000
const RETRY_MS = [5_000, 15_000, 30_000]

/**
 * A Polymarket connection: positions from the Data API, priced live from the
 * market channel. Read-only; trading is added on top when the connection
 * holds a session key.
 */
export function watchPolymarket(
  conn: { id: string; mode: Mode; account: string; canTrade?: boolean },
  events: WatchEvents,
  /** Trading connections: the bets waiting on the wallet (read with each refresh). */
  readOrders?: () => Promise<VenueOrder[]>,
): VenueWatch {
  const { onSnapshot, onError } = events
  /** Trades before the stream started are history, not news. */
  let tradesSince = Math.floor(Date.now() / 1000)
  const seenTrades = new Set<string>()
  let rows: PositionRow[] = []
  let orders: VenueOrder[] = []
  const live = new Map<string, number>()
  let unsubscribe: () => void = () => {}
  let subscribedKey = ''
  let stopped = false

  const emit = () => {
    if (stopped) return
    const predictions = rows.map((row) =>
      toPrediction(
        row,
        { connectionId: conn.id, mode: conn.mode, canTrade: conn.canTrade },
        live.get(row.token_id) ?? row.current_price,
      ),
    )
    onSnapshot({
      connectionId: conn.id,
      venue: 'polymarket',
      mode: conn.mode,
      accountValueUsd: predictions.reduce((sum, p) => sum + p.valueUsd, 0),
      positions: [],
      predictions,
      ...(readOrders ? { orders } : {}),
      asOf: Date.now(),
    })
  }

  const follow = (tokenIds: string[]) => {
    const key = [...tokenIds].sort().join(',')
    if (key === subscribedKey) return
    unsubscribe()
    subscribedKey = key
    for (const id of live.keys()) if (!tokenIds.includes(id)) live.delete(id)
    unsubscribe = tokenIds.length
      ? odds.subscribe(tokenIds, (tokenId, price) => {
          live.set(tokenId, price)
          emit()
        })
      : () => {}
  }

  /** New trades since the last look become fills in Activity. */
  const checkTrades = async () => {
    if (!events.onFill) return
    try {
      const trades = await fetchRecentTrades(conn.account)
      for (const t of trades.reverse()) {
        const id = `${t.transaction_hash}:${t.token_id}:${t.side}:${t.size}`
        if (t.timestamp < tradesSince || seenTrades.has(id)) continue
        seenTrades.add(id)
        events.onFill({
          connectionId: conn.id,
          orderId: null,
          fillId: id,
          market: t.title,
          outcome: t.outcome,
          tokenId: t.token_id,
          side: t.side === 'BUY' ? 'buy' : 'sell',
          size: t.size,
          price: t.price,
          valueUsd: t.usdc_size ?? t.size * t.price,
          at: t.timestamp * 1000,
        })
      }
      tradesSince = Math.max(tradesSince, ...trades.map((t) => t.timestamp))
    } catch {
      // Trades are a nicety; positions and odds carry on without them.
    }
  }

  /** A failed read is retried soon (5 s, 15 s, 30 s), not a whole refresh later. */
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let failures = 0

  const readOrdersNow = async () => {
    if (!readOrders) return
    try {
      orders = await readOrders()
    } catch {
      // A failed read keeps the last list: waiting bets don't vanish on a blip.
    }
  }

  const refresh = async () => {
    void checkTrades()
    const ordersRead = readOrdersNow()
    try {
      rows = await fetchOpenPositions(conn.account)
      failures = 0
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Polymarket is not answering')
      if (!stopped && !retryTimer) {
        const wait = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]!
        failures++
        retryTimer = setTimeout(() => {
          retryTimer = null
          void refresh()
        }, wait)
      }
      return
    }
    if (stopped) return
    // Won markets have settled at $1; there is nothing left to stream for them.
    follow(rows.filter((row) => !row.redeemable).map((row) => row.token_id))
    await ordersRead
    emit()
  }

  void refresh()
  const timer = setInterval(() => void refresh(), POSITIONS_REFRESH_MS)

  return {
    stop: () => {
      stopped = true
      clearInterval(timer)
      if (retryTimer) clearTimeout(retryTimer)
      unsubscribe()
    },
    refresh,
  }
}
