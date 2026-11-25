import { allLiveConnections, type ConnectionRow, mergeConnectionMeta } from '../connections/repo'
import { shortAddress } from '../wallets/send'
import { unwatchWalletAddress, walletAlertsAvailable, watchWalletAddress, webhookUrl } from './alerts'

/**
 * Keeps one Nansen alert per connected Live Trust Wallet, pointed at the
 * current webhook address (development tunnels change it on every start).
 * The alert's id and address live in the connection's metadata; disconnecting
 * deletes the alert (connections/repo revokeConnection).
 */
export async function ensureWalletAlert(row: ConnectionRow): Promise<void> {
  if (row.venue !== 'trust' || row.mode !== 'live' || !walletAlertsAvailable()) return
  const url = webhookUrl()
  const alertId = typeof row.meta.nansenAlertId === 'string' ? row.meta.nansenAlertId : null
  if (alertId && row.meta.nansenWebhook === url) return
  if (alertId) await unwatchWalletAddress(alertId).catch(() => {})
  const id = await watchWalletAddress(row.accountRef, `Trust ${shortAddress(row.accountRef)}`)
  await mergeConnectionMeta(row.id, { nansenAlertId: id, nansenWebhook: id ? url : null })
  if (!id) console.warn('[nansen] couldn’t start the wallet alert; wallet moves won’t show for now')
}

/** At start: every Live Trust Wallet gets its alert, at today's address. */
export async function syncWalletAlerts(): Promise<void> {
  if (!walletAlertsAvailable()) return
  for (const row of await allLiveConnections()) {
    if (row.venue === 'trust' && row.mode === 'live') await ensureWalletAlert(row)
  }
}
