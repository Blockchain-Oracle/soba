import { COIN_SYMBOL, SPOT_CHART_RANGES, TradeRequestSchema } from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import { liveFor } from '../live/user-live'
import { rateLimiter } from '../net/client-ip'
import { CLIP, speechAvailable, transcribeClip } from '../voice/stt'
import type { AuthedEnv } from './middleware'

/**
 * Trading from the website, the same way the glasses do it: prepare (checked
 * against live state and worded like the lens's read-back), then confirm once.
 * The order itself never leaves the server; the page only holds the ticket id.
 */
export const trade = new Hono<AuthedEnv>()

/** A person trading by hand: 30 prepares and 30 confirms a minute is plenty. */
const preparing = rateLimiter(30, 60_000)
const confirming = rateLimiter(30, 60_000)
const TicketId = z.string().uuid()

trade.post('/prepare', async (c) => {
  const userId = c.get('userId')
  if (!preparing(userId)) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  const body = TradeRequestSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? 'Check the order.' }, 400)
  const prepared = await liveFor(userId).prepareTrade(body.data)
  return prepared.ok ? c.json({ ticket: prepared.ticket }) : c.json({ receipt: prepared.receipt }, 422)
})

/** A swap card asks for its coin's price as it changes; a minute of that is about 60. */
const quoting = rateLimiter(120, 60_000)
const SpotQuery = z.object({
  connectionId: z.string().min(1).max(64),
  coin: z.string().regex(COIN_SYMBOL, 'Unknown coin'),
  /** Wallets: which network's rate. */
  network: z
    .string()
    .regex(/^[a-z0-9-]{1,32}$/)
    .optional(),
})

/** A spot coin's price on one of the user's logins (the venue's own book, so Testnet reads Testnet). */
trade.get('/spot-price', async (c) => {
  const userId = c.get('userId')
  if (!quoting(userId)) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  const query = SpotQuery.safeParse({
    connectionId: c.req.query('connectionId'),
    coin: c.req.query('coin'),
    network: c.req.query('network'),
  })
  if (!query.success) return c.json({ error: query.error.issues[0]?.message ?? 'Check the coin.' }, 400)
  const price = await liveFor(userId).spotQuote(query.data.connectionId, query.data.coin, query.data.network)
  return price === null ? c.json({ error: 'No price right now' }, 404) : c.json({ price })
})

const ChartQuery = SpotQuery.extend({ range: z.enum(SPOT_CHART_RANGES as [string, ...string[]]) })

/** A spot coin's price history on one of the user's logins, from the venue's own spot book. */
trade.get('/spot-chart', async (c) => {
  const userId = c.get('userId')
  if (!quoting(userId)) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  const query = ChartQuery.safeParse({
    connectionId: c.req.query('connectionId'),
    coin: c.req.query('coin'),
    range: c.req.query('range'),
  })
  if (!query.success) return c.json({ error: query.error.issues[0]?.message ?? 'Check the coin.' }, 400)
  const { connectionId, coin, range } = query.data
  const points = await liveFor(userId)
    .spotChart(connectionId, coin, range as (typeof SPOT_CHART_RANGES)[number])
    .catch(() => null)
  return points === null ? c.json({ error: 'No chart right now' }, 404) : c.json({ points })
})

trade.post('/:id/confirm', async (c) => {
  const userId = c.get('userId')
  if (!confirming(userId)) return c.json({ error: 'Too many in a minute. Try again shortly.' }, 429)
  const id = TicketId.safeParse(c.req.param('id'))
  if (!id.success) return c.json({ error: 'Unknown ticket.' }, 404)
  const timeZone = z.string().max(64).optional().safeParse(c.req.header('x-time-zone')).data
  const receipt = await liveFor(userId).confirmTrade(id.data, timeZone)
  return c.json({ receipt }, receipt.ok ? 200 : 422)
})

/** Ask Sōba: what someone typed or said on the website, read by the same brain as the glasses. */
export const ask = new Hono<AuthedEnv>()

/** The reader costs money per question: as many a minute as the glasses get, plus some typing slack. */
const asking = rateLimiter(12, 60_000)
export const AskSchema = z.object({
  text: z.string().trim().min(1, 'Ask something').max(300, 'Keep it short'),
})

/**
 * Ask by voice: the browser records a short clip, ElevenLabs writes it down,
 * then it is asked like typed words. The words heard come back with the answer.
 */
ask.post('/voice', async (c) => {
  const userId = c.get('userId')
  if (!speechAvailable()) return c.json({ error: 'Voice isn’t set up on this server.' }, 503)
  if (!asking(userId)) return c.json({ error: 'That’s a lot in a minute. Try again shortly.' }, 429)
  const length = Number(c.req.header('content-length') ?? 0)
  if (length > CLIP.maxBytes) return c.json({ error: 'Keep it under 20 seconds.' }, 413)
  const audio = await c.req.blob().catch(() => null)
  if (!audio || audio.size === 0 || audio.size > CLIP.maxBytes)
    return c.json({ error: 'No audio came through.' }, 400)
  const live = liveFor(userId)
  const heard = await transcribeClip(audio, live.askKeyterms(c.get('firstName')))
  if (!heard.ok)
    return c.json({ heard: '', reply: { kind: 'refuse', lines: [heard.reason, 'Try again, or type it'] } })
  return c.json({ heard: heard.text, reply: await live.ask(heard.text, c.get('firstName')) })
})

ask.post('/', async (c) => {
  const userId = c.get('userId')
  if (!asking(userId)) return c.json({ error: 'That’s a lot in a minute. Try again shortly.' }, 429)
  const body = AskSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? 'Ask something.' }, 400)
  return c.json({ reply: await liveFor(userId).ask(body.data.text, c.get('firstName')) })
})
