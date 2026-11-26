import { Hono } from 'hono'
import { z } from 'zod'
import { auth } from '../auth'
import { liveFor } from '../live/user-live'
import { rateLimiter } from '../net/client-ip'
import { startSandbox } from '../sandbox/guests'
import { isGuest, SANDBOX } from '../sandbox/limits'
import { PAPER } from '../venues/paper/state'

/**
 * /sandbox (plan R5-6): a guest's paper account and the "what if the price
 * moves?" handle. Guests only: a signed-in member never gets a paper account.
 */
export const sandbox = new Hono<{ Variables: { userId: string; startedAt: number } }>()

sandbox.use('*', async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session) return c.json({ error: 'Open the sandbox first.' }, 401)
  if (!isGuest(session.user)) return c.json({ error: 'The sandbox is for visitors.' }, 403)
  c.set('userId', session.user.id)
  c.set('startedAt', new Date(session.user.createdAt).getTime())
  await next()
})

/** The guest's paper account, made on the first visit; with when the guest's hour ends. */
sandbox.post('/start', async (c) => {
  const started = await startSandbox(c.get('userId'))
  return c.json({ ...started, endsAt: c.get('startedAt') + SANDBOX.guestTtlMs })
})

const nudges = rateLimiter(SANDBOX.nudgesPerMinute, 60_000)
const NudgeSchema = z.object({
  symbol: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,12}$/),
  /** A share of the live price: 0.05 = 5% higher. */
  offset: z.number().min(-PAPER.maxOffset).max(PAPER.maxOffset),
})

/** "What if": move a coin's paper price; every rule and alert re-checks against it. */
sandbox.post('/nudge', async (c) => {
  const userId = c.get('userId')
  if (!nudges(userId)) return c.json({ error: 'Slow down a little.' }, 429)
  const body = NudgeSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'Send a coin and an offset between -0.3 and 0.3.' }, 400)
  const moved = liveFor(userId).nudgePaper(body.data.symbol, body.data.offset)
  if (!moved) return c.json({ error: 'The sandbox is asleep. Reload the page.' }, 409)
  return c.json({ ok: true })
})
