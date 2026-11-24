import { createMiddleware } from 'hono/factory'
import { auth } from '../auth'

export type AuthedEnv = { Variables: { userId: string } }

/** Signed-in website users only (Better Auth session cookie). */
export const requireUser = createMiddleware<AuthedEnv>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session) return c.json({ error: 'Sign in first.' }, 401)
  c.set('userId', session.user.id)
  await next()
})
