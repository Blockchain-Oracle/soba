import { HISTORY_RANGES, type HistoryRange, type PortfolioHistory } from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import { liveConnections } from '../connections/repo'
import { DEMO_LIMITS, DEMO_USER_ID } from '../demo/constants'
import { portfolioHistory } from '../history/history'
import { liveFor } from '../live/user-live'
import { readTicker } from '../market/ticker'
import { clientIp, rateLimiter } from '../net/client-ip'
import { AskSchema } from './trade'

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
  // `?try=1`: the website's try-it lens, with every action a trading account offers (it never sends).
  return c.json({ cards: c.req.query('try') ? live.rehearsalDeck() : live.previewDeck(), at: Date.now() })
})

/**
 * Ask the demo a question (read-only: answers only, any trade is refused).
 * The reader costs money, so each visitor gets a few a minute and the whole
 * demo a capped number an hour.
 */
const askPerVisitor = rateLimiter(4, 60_000)
const askPerHour = rateLimiter(DEMO_LIMITS.askPerHour, 60 * 60_000)
demo.post('/ask', async (c) => {
  if (!askPerVisitor(clientIp(c)))
    return c.json({ error: 'That’s a lot in a minute. Try again shortly.' }, 429)
  const body = AskSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? 'Ask something.' }, 400)
  if (!askPerHour('demo')) return c.json({ error: 'The demo is busy. Sign up to keep asking.' }, 429)
  return c.json({ reply: await liveFor(DEMO_USER_ID).ask(body.data.text, 'there') })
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
