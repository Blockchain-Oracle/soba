import { VENUES } from '@soba/core'
import { allLiveConnections, logActivity, revokeConnection } from '../connections/repo'
import { liveFor } from '../live/user-live'
import { extendSessions, onWcSessionEnded, walletConnectEnabled, wcClient } from './evm/walletconnect'

/** WalletConnect sessions last a week from their last extension; extend daily. */
const EXTEND_EVERY_MS = 24 * 60 * 60_000

async function trustTopics(): Promise<string[]> {
  const rows = await allLiveConnections()
  return rows.flatMap((r) => (r.venue === 'trust' && typeof r.meta.topic === 'string' ? [r.meta.topic] : []))
}

/**
 * Keep wallet sessions healthy: start the WalletConnect client when there are
 * Trust logins (so a session ended in the wallet ends here too) and extend
 * every session once a day.
 */
export async function startWalletJobs(): Promise<void> {
  if (!walletConnectEnabled()) return
  onWcSessionEnded((topic) => {
    void (async () => {
      const row = (await allLiveConnections()).find((r) => r.venue === 'trust' && r.meta.topic === topic)
      if (!row) return
      await revokeConnection(row)
      await logActivity({
        userId: row.userId,
        connectionId: row.id,
        venue: row.venue,
        mode: row.mode,
        kind: 'disconnect',
        status: 'done',
        summary: `${VENUES.trust.name} ended the connection`,
      })
      await liveFor(row.userId).connectionsChanged()
    })().catch(() => {})
  })
  const extend = () =>
    void trustTopics()
      .then(extendSessions)
      .catch(() => {})
  if ((await trustTopics()).length > 0) await wcClient().catch(() => null)
  extend()
  setInterval(extend, EXTEND_EVERY_MS).unref()
}
