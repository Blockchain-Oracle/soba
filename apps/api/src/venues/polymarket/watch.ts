import type { Mode } from '@soba/core'
import { erc20Abi } from 'viem'
import { publicClientFor } from '../../wallets/evm/balances'
import { chainByKey } from '../../wallets/evm/chains'
import type { VenueOrder, VenueWatch, WatchEvents } from '../types'
import { fetchOpenPositions, fetchRecentTrades, type PositionRow, toPrediction } from './data'
import { odds } from './odds'

/** Holdings change only when the user trades or a market resolves; odds stream live in between. */
const POSITIONS_REFRESH_MS = 60_000
const RETRY_MS = [5_000, 15_000, 30_000]
/**
 * pUSD, Polymarket's dollar on Polygon (6 decimals), held by the account
 * wallet for every wallet type (docs.polymarket.com/concepts/pusd).
 */
const PUSD = '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB' as const
const PUSD_DECIMALS = 6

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
  /** pUSD in the account: what a bet spends (null until read). */
  let cash: number | null = null

  const readCash = async () => {
    const polygon = chainByKey('polygon')
    if (!polygon) return
    try {
      const raw = await publicClientFor(polygon).readContract({
        address: PUSD,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [conn.account as `0x${string}`],
      })
      cash = Number(raw) / 10 ** PUSD_DECIMALS
    } catch {
      // A failed read keeps the last balance.
    }
  }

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
      // Total is the bets plus the cash waiting to bet with.
      accountValueUsd: predictions.reduce((sum, p) => sum + p.valueUsd, 0) + (cash ?? 0),
      freeUsd: cash,
      wallets: {
        free: cash === null ? null : { name: 'balance', usd: cash, coin: 'pUSD' },
        elsewhere: [],
        canMove: false,
      },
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
    const cashRead = readCash()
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
    await Promise.all([ordersRead, cashRead])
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
