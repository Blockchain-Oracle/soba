import { setDefaultResultOrder } from 'node:dns'
import { serve } from '@hono/node-server'
import { ExchangeClosedByUser } from 'ccxt'
import { WebSocketServer } from 'ws'
import { app } from './app'
import { startCallTracker } from './calls/tracker'
import { runMigrations } from './db/migrate'
import { seedDemo } from './demo/seed'
import { env } from './env'
import { startHistorySampler } from './history/sampler'
import { startAgentChecks } from './live/agent-check'
import { recheckCutOffSends } from './live/user-live'
import { syncWalletAlerts } from './nansen/wallet-alerts'
import { startGuestSweeper } from './sandbox/guests'
import { startShortcutWatcher } from './shortcuts/watcher'
import { startTelegramBot, stopTelegramBot } from './telegram/bot'
import { startTelegramSummaries } from './telegram/summary'
import { seedHouse } from './try/house'
import { startTrySweeper } from './try/lease'
import { warmMarkets } from './venues/cex/exchange'
import { startWalletJobs } from './wallets/jobs'
import { isTonManifestError } from './wallets/ton/connect'

// Exchange keys are locked to our IPv4 address; never let a request leave over IPv6.
setDefaultResultOrder('ipv4first')

// A wallet that can't read Sōba's manifest is one failed connect (already shown
// on the website), not a reason to stop. Anything else still stops the process.
process.on('unhandledRejection', (reason) => {
  if (isTonManifestError(reason)) {
    console.warn('[gram] a wallet couldn’t read the TON Connect manifest')
    return
  }
  // An exchange stream Sōba closed on purpose (an engine stopping, a login removed): ccxt rejects
  // the waits it still held, which nothing needs any more. Not a reason to stop.
  if (reason instanceof ExchangeClosedByUser) return
  throw reason
})

await runMigrations()
await seedDemo().catch((error) => console.warn(`[demo] seed failed: ${String(error).slice(0, 120)}`))
// Try: Sōba's practice logins lent to visitors (from Coolify secrets), and the seats coming back.
await seedHouse()
  .then(({ seats, shared }) => console.log(`[try] ${seats} seat(s), ${shared} shared login(s)`))
  .catch((error) => console.warn(`[try] seed failed: ${String(error).slice(0, 120)}`))
startTrySweeper()
warmMarkets()
startHistorySampler()
startAgentChecks()
// Sandbox guests last an hour (plan R5-6).
startGuestSweeper()
void startWalletJobs().catch((error) => console.warn(`[wallets] ${String(error).slice(0, 120)}`))
void startTelegramBot().catch((error) => console.warn(`[telegram] ${String(error).slice(0, 160)}`))
startCallTracker()
startTelegramSummaries()
// Armed shortcuts keep their user's engine running with nothing open (plan §R5.5).
startShortcutWatcher()
void syncWalletAlerts().catch((error) => console.warn(`[nansen] ${String(error).slice(0, 120)}`))
// Sends a restart cut off mid-flight are checked against their accounts, then settled (R6-5).
void recheckCutOffSends().catch((error) => console.warn(`[money] ${String(error).slice(0, 120)}`))

const wss = new WebSocketServer({ noServer: true })

const server = serve({ fetch: app.fetch, port: env.PORT, websocket: { server: wss } }, (info) => {
  console.log(`soba-api listening on http://localhost:${info.port}`)
})

/** How long open sockets and database work get to finish before the process exits. */
const SHUTDOWN_GRACE_MS = 1_500

/**
 * Stop taking connections at once (frees the port for the next instance: a
 * deploy, or a dev restart), close open sockets so clients reconnect to the
 * new one, then exit.
 */
function shutdown(signal: string): void {
  console.log(`soba-api stopping (${signal})`)
  server.close()
  void stopTelegramBot()
  for (const client of wss.clients) client.close(1012, 'Restarting')
  setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS).unref()
}
process.once('SIGTERM', () => shutdown('SIGTERM'))
process.once('SIGINT', () => shutdown('SIGINT'))
