import type { Mode } from '@soba/core'
import type { AccountSnapshot, VenueWatch } from '../types'
import { fetchStops } from './actions'
import { info, subscriptionFor } from './clients'
import { type ClearinghouseLike, normalize, type StopOrder } from './normalize'

/** Stops change rarely; poll them, and refresh right after every action. */
const STOP_REFRESH_MS = 15_000

/**
 * Streams a Hyperliquid account: clearinghouseState over the WebSocket for
 * positions and marks, plus reduce-only stop orders by polling. Starts with a
 * REST read so the first card appears without waiting for the stream.
 */
export function watchHyperliquid(
  conn: { id: string; mode: Mode; address: string },
  onSnapshot: (snapshot: AccountSnapshot) => void,
  onError: (message: string) => void,
): VenueWatch {
  const user = conn.address as `0x${string}`
  let latest: ClearinghouseLike | null = null
  let stops: StopOrder[] = []
  let stopped = false
  let unsubscribe: (() => Promise<void>) | null = null
  const pooled = subscriptionFor(conn.mode, user)

  const emit = () => {
    if (!latest || stopped) return
    onSnapshot(normalize(latest, { connectionId: conn.id, mode: conn.mode, stops, asOf: Date.now() }))
  }

  const refreshStops = async () => {
    try {
      stops = await fetchStops(conn.mode, user)
      emit()
    } catch (error) {
      onError(`Couldn't read open orders: ${String(error).slice(0, 80)}`)
    }
  }

  void (async () => {
    try {
      latest = await info[conn.mode].clearinghouseState({ user })
      await refreshStops()
      emit()
      const sub = await pooled.client.clearinghouseState({ user }, (event) => {
        latest = event.clearinghouseState
        emit()
      })
      if (stopped) await sub.unsubscribe()
      else unsubscribe = () => sub.unsubscribe()
    } catch (error) {
      onError(`Couldn't reach Hyperliquid: ${String(error).slice(0, 80)}`)
    }
  })()

  const timer = setInterval(() => void refreshStops(), STOP_REFRESH_MS)

  return {
    stop: () => {
      stopped = true
      clearInterval(timer)
      void unsubscribe?.()
      pooled.release()
    },
    refresh: async () => {
      await refreshStops()
    },
  }
}
