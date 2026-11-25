import type { Ticker, TickerQuote } from '@soba/core'
import { z } from 'zod'
import { USER_AGENT } from '../net/user-agent'
import { info } from '../venues/hyperliquid/clients'

/**
 * The landing page's live strip: real Hyperliquid mids with their 24-hour
 * change, and one prediction market people are actually trading. One shared
 * read serves every visitor.
 */

const COINS = ['BTC', 'ETH', 'SOL', 'HYPE'] as const
const QUOTES_MS = 5_000
const MARKET_MS = 60_000
const GAMMA_EVENTS = 'https://gamma-api.polymarket.com/events'
/** A headline market should still be open to argument: not already decided, not ending today. */
const ODDS_RANGE = [0.08, 0.92] as const
const MIN_DAYS_LEFT = 2

let quotes: TickerQuote[] = []
let market: Ticker['market'] = null
let quotesAt = 0
let marketAt = 0

async function readQuotes(): Promise<void> {
  const [meta, ctxs] = await info.live.metaAndAssetCtxs()
  const names = meta.universe.map((u) => u.name)
  quotes = COINS.flatMap((symbol) => {
    const ctx = ctxs[names.indexOf(symbol)]
    if (!ctx) return []
    const price = Number(ctx.midPx ?? ctx.markPx)
    const prev = Number(ctx.prevDayPx)
    return Number.isFinite(price)
      ? [{ symbol, price, changePct: prev > 0 ? (price - prev) / prev : null }]
      : []
  })
  quotesAt = Date.now()
}

const MarketSchema = z.object({
  question: z.string(),
  outcomes: z.string(),
  outcomePrices: z.string(),
  oneDayPriceChange: z.number().nullable().optional(),
  volume24hr: z.number().nullable().optional(),
  endDate: z.string().nullable().optional(),
  closed: z.boolean().optional(),
  sportsMarketType: z.string().nullable().optional(),
  gameStartTime: z.string().nullable().optional(),
})
const EventSchema = z.object({ slug: z.string(), markets: z.array(z.unknown()).default([]) })

/** Where the headline comes from: markets about money, the kind a trader follows. */
const HEADLINE_TAGS = ['economy', 'crypto'] as const

async function readMarket(): Promise<void> {
  const soonest = Date.now() + MIN_DAYS_LEFT * 24 * 60 * 60 * 1000
  const candidates: { market: NonNullable<Ticker['market']>; volume: number }[] = []
  for (const tag of HEADLINE_TAGS) {
    const params = new URLSearchParams({
      tag_slug: tag,
      active: 'true',
      closed: 'false',
      order: 'volume24hr',
      ascending: 'false',
      limit: '6',
    })
    const response = await fetch(`${GAMMA_EVENTS}?${params}`, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) continue
    for (const raw of z.array(z.unknown()).parse(await response.json())) {
      const event = EventSchema.safeParse(raw)
      if (!event.success) continue
      for (const rawMarket of event.data.markets) {
        const m = MarketSchema.safeParse(rawMarket)
        // Single games end within hours whatever their listed end date says; skip them.
        if (!m.success || m.data.closed || m.data.sportsMarketType || m.data.gameStartTime) continue
        const price = (JSON.parse(m.data.outcomePrices) as string[]).map(Number)[0]
        const ends = m.data.endDate ? Date.parse(m.data.endDate) : Number.NaN
        if (price === undefined || !(price >= ODDS_RANGE[0] && price <= ODDS_RANGE[1])) continue
        if (!(ends > soonest)) continue
        candidates.push({
          volume: m.data.volume24hr ?? 0,
          market: {
            title: m.data.question,
            outcome: (JSON.parse(m.data.outcomes) as string[])[0] ?? 'Yes',
            price,
            change: typeof m.data.oneDayPriceChange === 'number' ? m.data.oneDayPriceChange : null,
            url: `https://polymarket.com/event/${event.data.slug}`,
          },
        })
      }
    }
  }
  const top = candidates.sort((a, b) => b.volume - a.volume)[0]
  if (top) {
    market = top.market
    marketAt = Date.now()
  }
}

/** The strip now, refreshing whatever is older than its interval first. */
export async function readTicker(): Promise<Ticker> {
  const now = Date.now()
  await Promise.all([
    now - quotesAt > QUOTES_MS ? readQuotes().catch(() => {}) : null,
    now - marketAt > MARKET_MS ? readMarket().catch(() => {}) : null,
  ])
  return { quotes, market, at: Math.max(quotesAt, marketAt) }
}
