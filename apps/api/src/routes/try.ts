import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { auth } from '../auth'
import { db } from '../db/client'
import { demoAccount, demoWallet } from '../db/schema'
import { startDemo } from '../demo/start'
import { rateLimiter } from '../net/client-ip'
import { isGuest } from '../sandbox/limits'
import { endTry, touchTry } from '../try/lease'

/**
 * The demo account: a visitor with no sign-up, or a member in Demo, gets their
 * Demo world filled by Sōba (lent exchange demo seats, their own Hyperliquid
 * Testnet). Nothing here touches Real.
 */
export const tryRoutes = new Hono<{ Variables: { userId: string; guest: boolean } }>()

tryRoutes.use('*', async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers })
  if (!session) return c.json({ error: 'Start Try first.' }, 401)
  c.set('userId', session.user.id)
  c.set('guest', isGuest(session.user))
  await next()
})

/** A few starts a minute per visitor: each one takes a lock. */
const starting = rateLimiter(10, 60_000)

/** Lend a seat (or keep the one held): which apps came, which are busy, and until when. */
tryRoutes.post('/start', async (c) => {
  if (!starting(c.get('userId'))) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  return c.json(await startDemo(c.get('userId'), { guest: c.get('guest') }))
})

/** Still here: the seat stays theirs another 12 minutes. */
tryRoutes.post('/touch', async (c) => c.json({ held: await touchTry(c.get('userId')) }))

/** Done trying: the seat goes back now. */
tryRoutes.post('/end', async (c) => {
  await endTry(c.get('userId'))
  return c.json({ ok: true })
})

/** How this account's demo is set up: its own Hyperliquid Testnet and its Sōba demo wallet, and why not yet. */
tryRoutes.get('/status', async (c) => {
  const userId = c.get('userId')
  const [hl] = await db.select().from(demoAccount).where(eq(demoAccount.userId, userId))
  const [wallet] = await db.select().from(demoWallet).where(eq(demoWallet.userId, userId))
  const reason = (error: string | null) => (error ? error.slice(0, 200) : null)
  return c.json({
    hyperliquid: hl ? { state: hl.state, granted: hl.grantedUsd, lastError: reason(hl.lastError) } : null,
    wallet: wallet
      ? {
          state: wallet.state,
          evm: Boolean(wallet.evmConnectionId),
          ton: Boolean(wallet.tonConnectionId),
          lastError: reason(wallet.lastError),
        }
      : null,
  })
})
