import { upgradeWebSocket } from '@hono/node-server'
import { SOCKET } from '@soba/core'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { auth, telegramLoginEnabled } from './auth'
import { env } from './env'
import { GlassesConnection } from './gateway/glasses'
import { hub } from './gateway/hub'
import { activityRoutes, connections } from './routes/connections'
import { requireUser } from './routes/middleware'

type Variables = { userId: string }

export const app = new Hono<{ Variables: Variables }>()

// CORS only on HTTP routes. WebSocket routes must stay free of header-changing
// middleware (Hono docs: upgradeWebSocket mutates headers).
app.use('/api/*', cors({ origin: env.WEB_ORIGIN, credentials: true }))
// The website's status lamp reads this; it carries no user data.
app.use('/health', cors({ origin: env.WEB_ORIGIN }))

app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))

app.get('/api/config', (c) => c.json({ telegramLogin: telegramLoginEnabled }))

for (const path of ['/api/connections', '/api/connections/*', '/api/activity', '/api/activity/*']) {
  app.use(path, requireUser)
}
app.route('/api/connections', connections)
app.route('/api/activity', activityRoutes)

app.get('/health', (c) => c.json({ ok: true, service: 'soba-api', at: Date.now() }))

/** The glasses plugin. Auth happens inside the socket (pairing or a stored token). */
app.get(
  SOCKET.path,
  upgradeWebSocket(() => {
    let connection: GlassesConnection | null = null
    return {
      onOpen(_event, ws) {
        connection = new GlassesConnection(ws)
      },
      onMessage(event, ws) {
        connection ??= new GlassesConnection(ws)
        connection.onMessage(event.data)
      },
      onClose() {
        connection?.onClose()
      },
    }
  }),
)

/** The website's live glasses mirror. Signed-in users only (session cookie). */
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
    return {
      onOpen(_event, ws) {
        hub.addMirror(userId, ws)
      },
      onClose(_event, ws) {
        hub.removeMirror(userId, ws)
      },
    }
  }),
)

export type AppType = typeof app
