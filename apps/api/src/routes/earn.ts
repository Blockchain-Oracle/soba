import { ModeSchema } from '@soba/core'
import { Hono } from 'hono'
import { liveFor } from '../live/user-live'
import { stakingValidators } from '../venues/hyperliquid/earn'
import type { AuthedEnv } from './middleware'

export const earn = new Hono<AuthedEnv>()

/**
 * What the user's apps can earn on, with what each holds in it now (plan
 * R4-6), in the mode they're viewing. The apps are read first (their streams
 * start for a moment when nobody is watching), then each one's products.
 */
earn.get('/', async (c) => {
  const mode = ModeSchema.optional().safeParse(c.req.query('mode'))
  if (!mode.success) return c.json({ error: 'Pick Real or Practice.' }, 400)
  const live = liveFor(c.get('userId'))
  await live.readPortfolio()
  return c.json({ products: await live.earnProducts(mode.data ?? live.viewMode) })
})

/** Hyperliquid's validators that take HYPE now, the most staked first (the website's picker). */
earn.get('/validators', async (c) => {
  const mode = ModeSchema.safeParse(c.req.query('mode') ?? 'live')
  if (!mode.success) return c.json({ error: 'Pick Mainnet or Testnet.' }, 400)
  try {
    return c.json({ validators: await stakingValidators(mode.data) })
  } catch {
    return c.json({ error: 'Hyperliquid isn’t answering right now.' }, 502)
  }
})
