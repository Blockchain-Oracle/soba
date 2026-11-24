import { setDefaultResultOrder } from 'node:dns'
import { serve } from '@hono/node-server'
import { WebSocketServer } from 'ws'
import { app } from './app'
import { runMigrations } from './db/migrate'
import { env } from './env'
import { warmMarkets } from './venues/cex/exchange'

// Exchange keys are locked to our IPv4 address; never let a request leave over IPv6.
setDefaultResultOrder('ipv4first')

await runMigrations()
warmMarkets()

const wss = new WebSocketServer({ noServer: true })

serve({ fetch: app.fetch, port: env.PORT, websocket: { server: wss } }, (info) => {
  console.log(`soba-api listening on http://localhost:${info.port}`)
})
