import { upgradeWebSocket } from '@hono/node-server'
import { SOCKET } from '@soba/core'
import { webhookCallback } from 'grammy'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { auth, googleLoginEnabled, telegramLoginEnabled } from './auth'
import { DEMO_LIMITS, DEMO_USER_ID } from './demo/constants'
import { env } from './env'
import { GlassesConnection } from './gateway/glasses'
import { hub } from './gateway/hub'
import { liveFor } from './live/user-live'
import { devCodeFor, showsDevCodes } from './mail'
import { readTicker } from './market/ticker'
import { signatureValid } from './nansen/alerts'
import { onWalletMove } from './nansen/moves'
import { clientIp } from './net/client-ip'
import { beta } from './routes/beta'
import { activityRoutes, connections } from './routes/connections'
import { demo } from './routes/demo'
import { earn } from './routes/earn'
import { glasses } from './routes/glasses'
import { market } from './routes/market'
import { me } from './routes/me'
import { requireUser } from './routes/middleware'
import { openRoutes } from './routes/open'
import { portfolio } from './routes/portfolio'
import { sandbox } from './routes/sandbox'
import { shortcutRoutes } from './routes/shortcuts'
import { callRoutes, telegramRoutes } from './routes/telegram'
import { ask, trade } from './routes/trade'
import { tryRoutes } from './routes/try'
import { contactRoutes, walletConnections } from './routes/wallets'
import { alertSettingsRoutes, watchlistRoutes } from './routes/watchlist'
import { getBot, TELEGRAM_WEBHOOK_PATH } from './telegram/bot'

/** A signed-in session as Better Auth returns it (a sandbox guest's, on the glasses socket). */
type AuthSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>
type Variables = { userId: string; visitorIp: string; guest?: boolean; guestSession?: AuthSession }

export const app = new Hono<{ Variables: Variables }>()

// CORS only on HTTP routes. WebSocket routes must stay free of header-changing
// middleware (Hono docs: upgradeWebSocket mutates headers).
app.use('/api/*', cors({ origin: env.WEB_ORIGIN, credentials: true }))
// The website's status lamp reads this; it carries no user data.
app.use('/health', cors({ origin: env.WEB_ORIGIN }))

app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))

/** Which sign-in methods this server offers (the sign-in card shows only those). */
app.get('/api/config', (c) =>
  c.json({
    signIn: { wallet: true, email: true, google: googleLoginEnabled, telegram: telegramLoginEnabled },
    // Kept for the current sign-in page until it moves to `signIn`.
    telegramLogin: telegramLoginEnabled,
    devCodes: showsDevCodes,
  }),
)

/**
 * Development only, with no email provider: the code just "sent" to an address,
 * so the sign-in page can show it. Answers 404 everywhere else.
 */
app.get('/api/dev/sign-in-code', (c) => {
  if (!showsDevCodes) return c.notFound()
  const code = devCodeFor(c.req.query('email') ?? '')
  return code ? c.json({ code }) : c.json({ error: 'No code for that address yet.' }, 404)
})

// Telegram updates in production (development uses long polling). Telegram signs each with the secret.
app.post(TELEGRAM_WEBHOOK_PATH, async (c) => {
  const bot = getBot()
  if (!bot || !env.TELEGRAM_WEBHOOK_SECRET) return c.notFound()
  return webhookCallback(bot, 'hono', { secretToken: env.TELEGRAM_WEBHOOK_SECRET })(c)
})

// Nansen wallet alerts (see nansen/alerts.ts). Nansen signs each delivery with our secret.
app.post('/api/nansen-webhook', async (c) => {
  if (!env.NANSEN_WEBHOOK_SECRET) return c.notFound()
  const raw = await c.req.text()
  if (!signatureValid(raw, c.req.header('x-nansen-signature')))
    return c.json({ error: 'Bad signature.' }, 401)
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return c.json({ error: 'Bad body.' }, 400)
  }
  void onWalletMove(payload).catch((error) =>
    console.warn(`[nansen] webhook failed: ${String(error).slice(0, 160)}`),
  )
  return c.json({ ok: true })
})

for (const base of [
  '/api/connections',
  '/api/activity',
  '/api/me',
  '/api/portfolio',
  '/api/glasses',
  '/api/contacts',
  '/api/watchlist',
  '/api/shortcuts',
  '/api/telegram',
  '/api/calls',
  '/api/trade',
  '/api/ask',
  '/api/earn',
]) {
  app.use(base, requireUser)
  app.use(`${base}/*`, requireUser)
}
// Sandbox guests keep their one paper account: connecting, changing or removing real ones needs a sign-up.
for (const path of ['/api/connections', '/api/connections/*', '/api/contacts', '/api/contacts/*']) {
  app.use(path, async (c, next) => {
    if (c.get('guest') && c.req.method !== 'GET')
      return c.json({ error: 'Sign up to connect your own accounts.' }, 403)
    await next()
  })
}
// Wallet pairing first: its paths sit beside the generic /:id routes.
app.route('/api/connections', walletConnections)
app.route('/api/connections', connections)
app.route('/api/contacts', contactRoutes)
app.route('/api/activity', activityRoutes)
app.route('/api/me/alerts', alertSettingsRoutes)
app.route('/api/me', me)
app.route('/api/watchlist', watchlistRoutes)
app.route('/api/shortcuts', shortcutRoutes)
app.route('/api/telegram', telegramRoutes)
app.route('/api/calls', callRoutes)
app.route('/api/portfolio', portfolio)
app.route('/api/demo', demo)
app.route('/api/sandbox', sandbox)
app.route('/api/try', tryRoutes)
app.route('/api/open', openRoutes)
app.route('/api/beta', beta)
app.route('/api/market', market)
app.route('/api/glasses', glasses)
app.route('/api/trade', trade)
app.route('/api/ask', ask)
app.route('/api/earn', earn)

app.get('/health', (c) => c.json({ ok: true, service: 'soba-api', at: Date.now() }))

/**
 * The glasses plugin. Auth happens inside the socket (pairing or a stored
 * token). The website's own glasses (a browser tab on usesoba.xyz: demo
 * glasses for a visitor or a member) are the one exception: the session cookie,
 * read here at the upgrade, only from the website's origin (so no other site
 * can open someone's socket).
 */
app.get(
  SOCKET.path,
  async (c, next) => {
    if (c.req.header('origin') === env.WEB_ORIGIN && c.req.header('cookie')) {
      const session = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null)
      if (session) c.set('guestSession', session)
    }
    await next()
  },
  upgradeWebSocket((c) => {
    const guest = c.get('guestSession') ?? null
    let connection: GlassesConnection | null = null
    return {
      onOpen(_event, ws) {
        connection = new GlassesConnection(ws, guest)
      },
      onMessage(event, ws) {
        connection ??= new GlassesConnection(ws, guest)
        connection.onMessage(event.data)
      },
      onClose() {
        connection?.onClose()
      },
    }
  }),
)

/**
 * The website's live socket: the glasses mirror, the live portfolio, mode
 * switches and activity pings. An open dashboard keeps the user's data flowing.
 * Signed-in users only (session cookie).
 */
app.get(
  '/ws/mirror',
  async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!session) return c.text('Sign in first', 401)
    c.set('userId', session.user.id)
    await next()
  },
  upgradeWebSocket((c) => {
    const userId = c.get('userId')
    let release: (() => void) | null = null
    return {
      onOpen(_event, ws) {
        hub.addMirror(userId, ws)
        const live = liveFor(userId)
        release = live.retain()
        live.viewerJoined()
      },
      onClose(_event, ws) {
        hub.removeMirror(userId, ws)
        release?.()
      },
    }
  }),
)

/** Open demo sockets per visitor IP: the demo is public, so keep any one visitor modest. */
const demoSockets = new Map<string, number>()

/** The ticker reaches open demo pages this often, and only while one is open. */
const TICKER_PUSH_MS = 5_000
let tickerTimer: ReturnType<typeof setInterval> | null = null
function pushTicker(): void {
  void readTicker().then((ticker) => hub.publishTicker(DEMO_USER_ID, ticker))
}
function syncTickerLoop(): void {
  const open = hub.mirrorCount(DEMO_USER_ID) > 0
  if (open && !tickerTimer) {
    pushTicker()
    tickerTimer = setInterval(pushTicker, TICKER_PUSH_MS)
  } else if (!open && tickerTimer) {
    clearInterval(tickerTimer)
    tickerTimer = null
  }
}

/** The public demo's live socket: the demo portfolio as it moves. No sign-in. */
app.get(
  '/ws/demo',
  async (c, next) => {
    const ip = clientIp(c)
    if ((demoSockets.get(ip) ?? 0) >= DEMO_LIMITS.socketsPerIp) return c.text('Too many demo tabs open', 429)
    c.set('visitorIp', ip)
    await next()
  },
  upgradeWebSocket((c) => {
    const ip = c.get('visitorIp')
    let release: (() => void) | null = null
    return {
      onOpen(_event, ws) {
        demoSockets.set(ip, (demoSockets.get(ip) ?? 0) + 1)
        hub.addMirror(DEMO_USER_ID, ws)
        const live = liveFor(DEMO_USER_ID)
        release = live.retain()
        live.viewerJoined()
        syncTickerLoop()
      },
      onClose(_event, ws) {
        const open = (demoSockets.get(ip) ?? 1) - 1
        if (open > 0) demoSockets.set(ip, open)
        else demoSockets.delete(ip)
        hub.removeMirror(DEMO_USER_ID, ws)
        release?.()
        syncTickerLoop()
      },
    }
  }),
)
