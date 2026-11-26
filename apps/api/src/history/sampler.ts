import { HISTORY, supportsNetwork } from '@soba/core'
import { allLiveConnections } from '../connections/repo'
import { openPnl, peekLive } from '../live/user-live'
import { readSecret } from '../vault'
import { readOnce } from '../venues/registry'
import { recordValue } from './store'

/** Wait this long after boot before the first sample, so start-up isn't crowded. */
const FIRST_RUN_DELAY_MS = 60_000

/**
 * Every hour, one value point for every connected app that nobody is watching
 * (watched apps are recorded every few minutes already). This is what gives
 * exchanges a history chart: they offer none of their own.
 */
export function startHistorySampler(): void {
  let running = false
  const run = async () => {
    if (running) return
    running = true
    try {
      const at = Math.floor(Date.now() / HISTORY.sampleEveryMs) * HISTORY.sampleEveryMs
      let sampled = 0
      for (const conn of await allLiveConnections()) {
        if (!supportsNetwork(conn.venue, conn.mode)) continue
        if (peekLive(conn.userId)?.isStreaming(conn.id)) continue
        // The sandbox's paper accounts live an hour and have no history page.
        if (conn.meta.paper !== undefined) continue
        const secret = conn.secretId ? await readSecret(conn.userId, conn.secretId).catch(() => null) : null
        const snapshot = await readOnce(conn, secret, HISTORY.sampleTimeoutMs)
        if (snapshot?.accountValueUsd === null || snapshot?.accountValueUsd === undefined) continue
        await recordValue({
          connectionId: conn.id,
          at,
          valueUsd: snapshot.accountValueUsd,
          pnlUsd: openPnl(snapshot),
        })
        sampled++
      }
      if (sampled) console.log(`[history] sampled ${sampled} app${sampled === 1 ? '' : 's'}`)
    } catch (error) {
      console.warn(`[history] sampler failed: ${String(error).slice(0, 120)}`)
    } finally {
      running = false
    }
  }
  setTimeout(() => {
    void run()
    setInterval(() => void run(), HISTORY.sampleEveryMs)
  }, FIRST_RUN_DELAY_MS)
}
