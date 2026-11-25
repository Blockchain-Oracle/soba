import type { SpotClearinghouseStateResponse } from '@nktkas/hyperliquid/api/info'
import type { Mode } from '@soba/core'
import type { Holding, VenueWatch, WatchEvents } from '../types'
import { fetchStops } from './actions'
import { info, subscriptionFor } from './clients'
import { type ClearinghouseLike, normalize, type StopOrder } from './normalize'
import { hyperliquidTotal } from './portfolio'
import { spotPrices } from './spot'

/** Stops change rarely; poll them, and refresh right after every action. */
const STOP_REFRESH_MS = 15_000
/** The account total and spot balances move slowly between trades; re-read them this often. */
const TOTAL_REFRESH_MS = 60_000
/** Spot dust isn't worth a row. */
const MIN_HOLDING_USD = 1

/**
 * Streams a Hyperliquid account: clearinghouseState over the WebSocket for
 * positions and marks, the account total and spot balances by polling, stop
 * orders by polling, and fills as they happen. Starts with REST reads so the
 * first card appears without waiting for the stream.
 *
 * The total is Hyperliquid's own (`portfolio`), moved live by the change in
 * perp value since it was read: in unified accounts spot USDC also backs the
 * perps, so perp value + spot value would count the same dollars twice.
 */
export function watchHyperliquid(
  conn: { id: string; mode: Mode; address: string },
  events: WatchEvents,
): VenueWatch {
  const user = conn.address as `0x${string}`
  let latest: ClearinghouseLike | null = null
  let stops: StopOrder[] = []
  let total: { totalUsd: number; perpUsd: number } | null = null
  let holdings: Holding[] = []
  let freeSpotUsd: number | null = null
  let stopped = false
  /** Hold the first snapshot until the total was read: a perp-only value would be wrong. */
  let ready = false
  const unsubscribers: (() => Promise<void>)[] = []
  const pooled = subscriptionFor(conn.mode, user)

  const emit = () => {
    if (!latest || stopped || !ready) return
    const snapshot = normalize(latest, { connectionId: conn.id, mode: conn.mode, stops, asOf: Date.now() })
    const perpNow = Number(latest.marginSummary.accountValue)
    const withdrawable = Number(latest.withdrawable ?? 0)
    events.onSnapshot({
      ...snapshot,
      accountValueUsd: total ? total.totalUsd + (perpNow - total.perpUsd) : perpNow,
      freeUsd: Math.max(withdrawable, freeSpotUsd ?? 0),
      holdings,
    })
  }

  const refreshStops = async () => {
    try {
      stops = await fetchStops(conn.mode, user)
      emit()
    } catch (error) {
      events.onError(`Couldn't read open orders: ${String(error).slice(0, 80)}`)
    }
  }

  const refreshTotal = async () => {
    try {
      const [next, spot, prices] = await Promise.all([
        hyperliquidTotal(conn.mode, user),
        info[conn.mode].spotClearinghouseState({ user }),
        spotPrices(conn.mode),
      ])
      // The perp value at the moment the total was taken, so live moves can be added on top.
      if (next) total = { totalUsd: next.totalUsd, perpUsd: next.perpUsd }
      holdings = toHoldings(spot, prices)
      freeSpotUsd = usdcAvailable(spot)
      emit()
    } catch (error) {
      events.onError(`Couldn't read the account total: ${String(error).slice(0, 80)}`)
    }
  }

  void (async () => {
    try {
      latest = await info[conn.mode].clearinghouseState({ user })
      await Promise.all([refreshStops(), refreshTotal()])
      ready = true
      emit()
      const state = await pooled.client.clearinghouseState({ user }, (event) => {
        latest = event.clearinghouseState
        emit()
      })
      unsubscribers.push(() => state.unsubscribe())
      if (events.onFill) {
        const onFill = events.onFill
        const fills = await pooled.client.userFills({ user, aggregateByTime: true }, (event) => {
          // The first message replays recent history; only new fills count.
          if (event.isSnapshot) return
          for (const f of event.fills) {
            const size = Number(f.sz)
            const price = Number(f.px)
            onFill({
              connectionId: conn.id,
              orderId: String(f.oid),
              fillId: `${f.hash}:${f.tid}`,
              market: f.coin,
              side: f.side === 'B' ? 'buy' : 'sell',
              size,
              price,
              valueUsd: size * price,
              at: f.time,
            })
          }
        })
        unsubscribers.push(() => fills.unsubscribe())
      }
      if (stopped) for (const off of unsubscribers) await off()
    } catch (error) {
      events.onError(`Couldn't reach Hyperliquid: ${String(error).slice(0, 80)}`)
    }
  })()

  const timers = [
    setInterval(() => void refreshStops(), STOP_REFRESH_MS),
    setInterval(() => void refreshTotal(), TOTAL_REFRESH_MS),
  ]

  return {
    stop: () => {
      stopped = true
      for (const timer of timers) clearInterval(timer)
      for (const off of unsubscribers) void off().catch(() => {})
      pooled.release()
    },
    refresh: async () => {
      await Promise.all([refreshStops(), refreshTotal()])
    },
  }
}

/** Spot balances worth a row, valued at the spot mark (USDC at $1), largest first. */
function toHoldings(spot: SpotClearinghouseStateResponse, prices: Map<string, number>): Holding[] {
  return spot.balances
    .map((b) => {
      const amount = Number(b.total)
      const price = b.coin === 'USDC' ? 1 : (prices.get(b.coin) ?? null)
      return { asset: b.coin, amount, valueUsd: price === null ? 0 : amount * price }
    })
    .filter((h) => h.amount > 0 && h.valueUsd >= MIN_HOLDING_USD)
    .sort((a, b) => b.valueUsd - a.valueUsd)
}

/** USDC free to use after maintenance margin (unified accounts keep perp collateral in spot). */
function usdcAvailable(spot: SpotClearinghouseStateResponse): number | null {
  const entry = (spot as { tokenToAvailableAfterMaintenance?: [number, string][] })
    .tokenToAvailableAfterMaintenance
  const usdc = entry?.find(([token]) => token === 0)
  return usdc ? Number(usdc[1]) : null
}
