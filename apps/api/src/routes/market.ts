import {
  BET_CATEGORIES,
  BET_CHART_RANGES,
  BET_VIEWS,
  type BetCategory,
  type BetChartRange,
  ModeSchema,
} from '@soba/core'
import { Hono } from 'hono'
import { z } from 'zod'
import { betEvent, betHistory, listBets } from '../market/bets'
import { assetQuotes } from '../market/llama'
import { perpMarkets } from '../market/perps'
import { nansenAvailable } from '../nansen/client'
import { coinContext } from '../nansen/context'
import { clientIp, rateLimiter } from '../net/client-ip'

/**
 * A coin's last 24 hours from Nansen, for the website's position detail (signed
 * in or the public demo). Public, so it is rate-limited per visitor; answers
 * are cached and shared per coin, and the server's daily credit budget caps
 * what any visitor can spend.
 */
export const market = new Hono()

/** Opening position details is a human pace: 30 a minute is plenty. */
const allowed = rateLimiter(30, 60_000)
/** Hyperliquid coin names: "ETH", "kPEPE", "1000BONK". */
const SYMBOL = /^[A-Za-z0-9]{1,16}$/

/** Browsing Markets: generous, since every visitor shares one cached read. */
const browsing = rateLimiter(120, 60_000)

/** Every Hyperliquid perp on a network (Live = mainnet, Practice = Testnet), busiest first. Public. */
market.get('/perps', async (c) => {
  if (!browsing(clientIp(c))) return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  const mode = ModeSchema.safeParse(c.req.query('mode') ?? 'live')
  if (!mode.success) return c.json({ error: 'Pick live or test.' }, 400)
  try {
    c.header('Cache-Control', 'public, max-age=15')
    return c.json({ mode: mode.data, markets: await perpMarkets(mode.data) })
  } catch {
    return c.json({ error: 'Hyperliquid can’t be reached right now.' }, 502)
  }
})

// ── Bets (Polymarket discovery, public) ──────────────────────────────────

const BetListQuery = z.object({
  view: z.enum(BET_VIEWS).default('trending'),
  category: z.enum(BET_CATEGORIES.map((c) => c.slug) as [BetCategory, ...BetCategory[]]).optional(),
  q: z.string().trim().max(80).optional(),
})

/** Trending, ending soon or new events, by category or a search. Public. */
market.get('/bets', async (c) => {
  if (!browsing(clientIp(c))) return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  const query = BetListQuery.safeParse(c.req.query())
  if (!query.success) return c.json({ error: 'Pick a view and a category.' }, 400)
  try {
    c.header('Cache-Control', 'public, max-age=30')
    return c.json({ events: await listBets(query.data) })
  } catch {
    return c.json({ error: 'Polymarket can’t be reached right now.' }, 502)
  }
})

/** One event with every open market. Public. */
market.get('/bets/event/:slug', async (c) => {
  if (!browsing(clientIp(c))) return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  const slug = z
    .string()
    .regex(/^[a-z0-9-]{1,160}$/)
    .safeParse(c.req.param('slug'))
  if (!slug.success) return c.json({ error: 'Unknown market.' }, 404)
  try {
    const event = await betEvent(slug.data)
    if (!event) return c.json({ error: 'Polymarket doesn’t have that market, or it has closed.' }, 404)
    c.header('Cache-Control', 'public, max-age=10')
    return c.json({ event })
  } catch {
    return c.json({ error: 'Polymarket can’t be reached right now.' }, 502)
  }
})

/** Coins' USD prices and 24-hour changes (DefiLlama), for holdings without a venue market. Public. */
market.get('/assets', async (c) => {
  if (!browsing(clientIp(c))) return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  const symbols = (c.req.query('symbols') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[A-Za-z0-9.₮]{1,16}$/.test(s))
    .slice(0, 60)
  if (!symbols.length) return c.json({ quotes: {} })
  try {
    c.header('Cache-Control', 'public, max-age=60')
    return c.json({ quotes: await assetQuotes(symbols) })
  } catch {
    return c.json({ error: 'Prices can’t be read right now.' }, 502)
  }
})

/** An outcome's price over a range. Public. */
market.get('/bets/history', async (c) => {
  if (!browsing(clientIp(c))) return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  const query = z
    .object({
      token: z.string().regex(/^\d{1,90}$/),
      range: z.enum(BET_CHART_RANGES as [BetChartRange, ...BetChartRange[]]),
    })
    .safeParse(c.req.query())
  if (!query.success) return c.json({ error: 'Pick an outcome and a range.' }, 400)
  try {
    c.header('Cache-Control', 'public, max-age=60')
    return c.json({ points: await betHistory(query.data.token, query.data.range) })
  } catch {
    return c.json({ error: 'Polymarket can’t be reached right now.' }, 502)
  }
})

market.get('/:symbol', async (c) => {
  if (!nansenAvailable()) return c.json({ available: false, context: null })
  if (!allowed(clientIp(c))) return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
  const symbol = c.req.param('symbol')
  if (!SYMBOL.test(symbol)) return c.json({ error: 'Unknown coin.' }, 400)
  const context = await coinContext(symbol)
  return c.json({ available: true, context })
})
