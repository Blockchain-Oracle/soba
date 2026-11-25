import { HISTORY_RANGES, type HistoryRange, type PortfolioHistory } from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import { liveConnections } from '../connections/repo'
import { DEMO_LIMITS, DEMO_USER_ID } from '../demo/constants'
import { portfolioHistory } from '../history/history'
import { liveFor } from '../live/user-live'
import { readTicker } from '../market/ticker'
import { clientIp, rateLimiter } from '../net/client-ip'

/**
 * The public, read-only demo: real public accounts, no sign-in. Only reads
 * exist here; the demo engine refuses every action anyway.
 */
export const demo = new Hono()

const allowed = rateLimiter(DEMO_LIMITS.requestsPerMinute, 60_000)

demo.use('*', async (c, next) => {
  if (!allowed(clientIp(c))) return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  await next()
})

demo.get('/portfolio', async (c) => c.json(await liveFor(DEMO_USER_ID).readPortfolio()))

/** The deck the demo's glasses show right now: the landing lens draws these exact cards. */
demo.get('/deck', async (c) => {
  const live = liveFor(DEMO_USER_ID)
  await live.readPortfolio()
  return c.json({ cards: live.previewDeck(), at: Date.now() })
})

/** Live market strip: Hyperliquid mids and one prediction market people are trading. */
demo.get('/ticker', async (c) => c.json(await readTicker()))

const historyCache = new Map<HistoryRange, { at: number; data: Promise<PortfolioHistory> }>()

demo.get('/history', async (c) => {
  const range = z.enum(HISTORY_RANGES).safeParse(c.req.query('range') ?? '1d')
  if (!range.success) return c.json({ error: 'Range is one of 1d, 1w, 1m, all.' }, 400)
  const hit = historyCache.get(range.data)
  if (hit && Date.now() - hit.at < DEMO_LIMITS.historyCacheMs) return c.json(await hit.data)
  const live = liveFor(DEMO_USER_ID)
  const data = (async () => {
    const [connections] = await Promise.all([
      liveConnections(DEMO_USER_ID),
      live.isRunning ? null : live.readPortfolio(),
    ])
    return portfolioHistory({ connections, mode: live.viewMode, range: range.data, live: live.liveValues() })
  })()
  data.catch(() => historyCache.delete(range.data))
  historyCache.set(range.data, { at: Date.now(), data })
  return c.json(await data)
})
