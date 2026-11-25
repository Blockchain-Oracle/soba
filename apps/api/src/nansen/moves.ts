import { connectionsWithAlert } from '../connections/repo'
import { env } from '../env'
import { liveFor } from '../live/user-live'
import { parseDelivery } from './move'

/**
 * A wallet-move delivery from Nansen (the alert on a user's own address, see
 * alerts.ts): find the wallet by the alert's id, then the same alert path as
 * everything else (Activity, lens, website, Telegram).
 */
export async function onWalletMove(payload: unknown): Promise<void> {
  const move = parseDelivery(payload)
  if (!move) {
    if (env.NODE_ENV === 'development') {
      console.log(`[nansen] webhook not understood: ${JSON.stringify(payload).slice(0, 600)}`)
    }
    return
  }
  for (const conn of await connectionsWithAlert(move.alertId)) {
    await liveFor(conn.userId).walletMoved(conn, move)
  }
}
