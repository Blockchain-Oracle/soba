import { createMiddleware } from 'hono/factory'
import { auth } from '../auth'
import { isGuest } from '../sandbox/limits'
import { displayName } from '../users'

export type AuthedEnv = { Variables: { userId: string; firstName: string; guest: boolean } }

/** Signed-in website users only (Better Auth session cookie). */
export const requireUser = createMiddleware<AuthedEnv>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session) return c.json({ error: 'Sign in first.' }, 401)
  c.set('userId', session.user.id)
  c.set('firstName', displayName(session.user))
  // A sandbox guest (an hour, no sign-up): the app works, but nothing reaches outside it.
  c.set('guest', isGuest(session.user))
  await next()
})
