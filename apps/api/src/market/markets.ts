import type { WatchCandidate } from '@soba/core'
import { z } from 'zod'
import { USER_AGENT } from '../net/user-agent'

/**
 * Prediction markets for watchlists (Polymarket's public Gamma API): search,
 * and each watched outcome's 24-hour change and whether it is still open.
 * Live odds come from the shared market socket (`venues/polymarket/odds.ts`).
 */

const GAMMA = 'https://gamma-api.polymarket.com'
const TIMEOUT_MS = 8_000
/** Markets shown per search. */
const SEARCH_LIMIT = 8
/** The 24-hour change and open/closed state change slowly. */
const INFO_MS = 5 * 60_000

const GammaMarket = z.object({
  question: z.string(),
  outcomes: z.string(),
  outcomePrices: z.string().optional(),
  clobTokenIds: z.string().optional(),
  oneDayPriceChange: z.number().nullable().optional(),
  endDate: z.string().nullable().optional(),
  closed: z.boolean().optional(),
  active: z.boolean().optional(),
  enableOrderBook: z.boolean().optional(),
  icon: z.string().nullable().optional(),
  slug: z.string().optional(),
  events: z.array(z.object({ slug: z.string() })).optional(),
})
type GammaMarket = z.infer<typeof GammaMarket>

const parseList = (raw: string | undefined): string[] => {
  try {
    const list: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(list) ? list.map(String) : []
  } catch {
    return []
  }
}

/** The headline outcome (the first: "Yes", "Up", a team) is what a watchlist follows. */
function candidate(market: GammaMarket, eventSlug: string | undefined): WatchCandidate | null {
  if (market.closed || market.active === false || market.enableOrderBook === false) return null
  const tokenId = parseList(market.clobTokenIds)[0]
  const outcome = parseList(market.outcomes)[0]
  if (!tokenId || !outcome) return null
  const price = Number(parseList(market.outcomePrices)[0])
  const ends = market.endDate ? Date.parse(market.endDate) : Number.NaN
  const slug = eventSlug ?? market.events?.[0]?.slug ?? market.slug
  return {
    kind: 'market',
    tokenId,
    outcome,
    title: market.question,
    url: slug ? `https://polymarket.com/event/${slug}` : 'https://polymarket.com',
    icon: market.icon ?? null,
    endsAt: Number.isFinite(ends) ? ends : null,
    price: Number.isFinite(price) ? price : null,
  }
}

async function gamma(path: string): Promise<unknown> {
  const response = await fetch(`${GAMMA}${path}`, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`Polymarket answered ${response.status}`)
  return response.json()
}

/** Open markets matching the words, busiest events first (Polymarket's own ranking). */
export async function searchMarkets(query: string): Promise<WatchCandidate[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const params = new URLSearchParams({ q, limit_per_type: '6', events_status: 'active' })
  const body = z
    .object({ events: z.array(z.object({ slug: z.string(), markets: z.array(z.unknown()).default([]) })) })
    .safeParse(await gamma(`/public-search?${params}`))
  if (!body.success) return []
  const found: WatchCandidate[] = []
  for (const event of body.data.events) {
    for (const raw of event.markets) {
      const market = GammaMarket.safeParse(raw)
      const item = market.success ? candidate(market.data, event.slug) : null
      if (item) found.push(item)
      if (found.length >= SEARCH_LIMIT) return found
    }
  }
  return found
}

export interface MarketInfo {
  /** Last price Polymarket reported (0–1), used until the live socket answers. */
  price: number | null
  change24h: number | null
  closed: boolean
}

const infoCache = new Map<string, { at: number; info: MarketInfo }>()

/** Each outcome's 24-hour change and open state, cached for a few minutes. */
export async function marketInfo(tokenIds: string[]): Promise<Map<string, MarketInfo>> {
  const now = Date.now()
  const missing = tokenIds.filter((id) => (infoCache.get(id)?.at ?? 0) < now - INFO_MS)
  if (missing.length) {
    const params = new URLSearchParams()
    for (const id of missing) params.append('clob_token_ids', id)
    try {
      const list = z.array(z.unknown()).parse(await gamma(`/markets?${params}`))
      for (const raw of list) {
        const market = GammaMarket.safeParse(raw)
        if (!market.success) continue
        const tokens = parseList(market.data.clobTokenIds)
        const prices = parseList(market.data.outcomePrices).map(Number)
        tokens.forEach((tokenId, i) => {
          if (!missing.includes(tokenId)) return
          const change = market.data.oneDayPriceChange ?? null
          infoCache.set(tokenId, {
            at: now,
            info: {
              price: Number.isFinite(prices[i]) ? (prices[i] as number) : null,
              // Polymarket reports the change of the first outcome; the second moves opposite.
              change24h: change === null ? null : i === 0 ? change : -change,
              closed: market.data.closed === true,
            },
          })
        })
      }
    } catch {
      // Keep whatever is cached; the live odds still flow.
    }
  }
  return new Map(
    tokenIds.flatMap((id) => {
      const cached = infoCache.get(id)
      return cached ? [[id, cached.info] as const] : []
    }),
  )
}

/** One market by its outcome token, for adding it to a watchlist (checks it is real and open). */
export async function lookupMarket(tokenId: string): Promise<WatchCandidate | null> {
  const list = z
    .array(z.unknown())
    .safeParse(await gamma(`/markets?clob_token_ids=${encodeURIComponent(tokenId)}`))
  if (!list.success) return null
  for (const raw of list.data) {
    const market = GammaMarket.safeParse(raw)
    if (!market.success) continue
    const found = candidate(market.data, undefined)
    if (found?.kind === 'market' && found.tokenId === tokenId) return found
  }
  return null
}
