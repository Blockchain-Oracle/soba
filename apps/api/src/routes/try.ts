import { Hono } from 'hono'
import { auth } from '../auth'
import { rateLimiter } from '../net/client-ip'
import { isGuest } from '../sandbox/limits'
import { endTry, startTry, touchTry } from '../try/lease'

/**
 * Try (`37-try-and-first-run.md`): a visitor with no sign-up gets Sōba's
 * practice logins lent to them. Guests only: a member has their own Practice.
 */
export const tryRoutes = new Hono<{ Variables: { userId: string } }>()

tryRoutes.use('*', async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session) return c.json({ error: 'Start Try first.' }, 401)
  if (!isGuest(session.user))
    return c.json({ error: 'You’re signed in: your own accounts have Practice for the same thing.' }, 403)
  c.set('userId', session.user.id)
  await next()
})

/** A few starts a minute per visitor: each one takes a lock. */
const starting = rateLimiter(10, 60_000)

/** Lend a seat (or keep the one held): which apps came, which are busy, and until when. */
tryRoutes.post('/start', async (c) => {
  if (!starting(c.get('userId'))) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  return c.json(await startTry(c.get('userId')))
})

/** Still here: the seat stays theirs another half hour. */
tryRoutes.post('/touch', async (c) => c.json({ held: await touchTry(c.get('userId')) }))

/** Done trying: the seat goes back now. */
tryRoutes.post('/end', async (c) => {
  await endTry(c.get('userId'))
  return c.json({ ok: true })
})
