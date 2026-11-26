import {
  BET_CHART,
  BETS,
  type BetCategory,
  type BetChartRange,
  type BetEvent,
  type BetMarket,
  type BetPoint,
  type BetQuote,
  type BetView,
} from '@soba/core'
import { z } from 'zod'

/**
 * Polymarket discovery for everyone (plan R4-4): trending, ending soon, new,
 * by category, search, one event, and an outcome's price history. Public
 * reads (Gamma for events and markets, the CLOB for history), cached briefly
 * so every visitor shares one read.
 */

const GAMMA = 'https://gamma-api.polymarket.com'
const CLOB = 'https://clob.polymarket.com'
const TIMEOUT_MS = 8_000

/** Gamma sends several fields as JSON text ("[\"Yes\",\"No\"]"); a few as numbers or strings. */
const jsonList = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : (JSON.parse(v) as unknown[]).map(String)))
const num = z.union([z.number(), z.string()]).transform(Number).optional().nullable()

const MarketSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  conditionId: z.string().default(''),
  question: z.string(),
  groupItemTitle: z.string().optional().nullable(),
  outcomes: jsonList.optional().nullable(),
  outcomePrices: jsonList.optional().nullable(),
  clobTokenIds: jsonList.optional().nullable(),
  acceptingOrders: z.boolean().optional().nullable(),
  active: z.boolean().optional().nullable(),
  closed: z.boolean().optional().nullable(),
  endDate: z.string().optional().nullable(),
  volume24hr: num,
  oneDayPriceChange: num,
  orderMinSize: num,
  orderPriceMinTickSize: num,
  bestAsk: num,
  bestBid: num,
  negRisk: z.boolean().optional().nullable(),
})

const EventSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  slug: z.string(),
  title: z.string(),
  image: z.string().optional().nullable(),
  icon: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  volume24hr: num,
  closed: z.boolean().optional().nullable(),
  description: z.string().optional().nullable(),
  tags: z
    .array(z.object({ slug: z.string().optional().nullable() }))
    .optional()
    .nullable(),
  markets: z.array(z.unknown()).optional().nullable(),
})

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : Number.NaN
  return Number.isFinite(t) ? t : null
}

/**
 * What a share of outcome `i` costs now. Gamma gives the first outcome's best
 * bid and ask; the second outcome's ask mirrors the first one's bid (buying No
 * at 38¢ is selling Yes at 62¢).
 */
function buyPrice(i: number, ask: number | null | undefined, bid: number | null | undefined): number | null {
  const price = i === 0 ? ask : bid ? 1 - bid : null
  return price && price > 0 && price < 1 ? Math.round(price * 1000) / 1000 : null
}

function toMarket(raw: unknown): BetMarket | null {
  const m = MarketSchema.safeParse(raw)
  if (!m.success) return null
  const names = m.data.outcomes ?? []
  const prices = m.data.outcomePrices ?? []
  const tokens = m.data.clobTokenIds ?? []
  // A market Polymarket can't trade yet (no tokens) isn't worth a row.
  if (!names.length || names.length !== tokens.length) return null
  return {
    id: m.data.id,
    conditionId: m.data.conditionId,
    question: m.data.question,
    label: m.data.groupItemTitle?.trim() || null,
    outcomes: names.map((name, i) => ({
      name,
      tokenId: tokens[i] ?? '',
      price: Number(prices[i] ?? Number.NaN),
      buy: buyPrice(i, m.data.bestAsk, m.data.bestBid),
    })),
    acceptingOrders: m.data.acceptingOrders === true,
    closed: m.data.closed === true,
    endsAt: time(m.data.endDate),
    volume24hUsd: m.data.volume24hr ?? 0,
    change24h: m.data.oneDayPriceChange ?? null,
    minShares: m.data.orderMinSize ?? 5,
    tick: m.data.orderPriceMinTickSize ?? 0.01,
    negRisk: m.data.negRisk === true,
  }
}

/** Rules are long; an event page shows them, a list never does. */
const RULES_MAX = 4_000

function toEvent(raw: unknown, withRules = false): BetEvent | null {
  const e = EventSchema.safeParse(raw)
  if (!e.success) return null
  const markets = (e.data.markets ?? []).map(toMarket).filter((m): m is BetMarket => m !== null && !m.closed)
  // One winner among many (an election, a rate decision): the likeliest first, as
  // Polymarket shows them. Side markets (a game's props): the busiest first.
  const oneWinner = markets.some((m) => m.negRisk)
  markets.sort((a, b) =>
    oneWinner ? (b.outcomes[0]?.price ?? 0) - (a.outcomes[0]?.price ?? 0) : b.volume24hUsd - a.volume24hUsd,
  )
  if (!markets.length) return null
  return {
    id: e.data.id,
    slug: e.data.slug,
    title: e.data.title,
    image: e.data.image || e.data.icon || null,
    endsAt: time(e.data.endDate),
    volume24hUsd: e.data.volume24hr ?? 0,
    closed: e.data.closed === true,
    tags: (e.data.tags ?? []).map((t) => t.slug ?? '').filter(Boolean),
    ...(withRules ? { rules: e.data.description?.trim().slice(0, RULES_MAX) || null } : {}),
    markets,
  }
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`Polymarket answered ${response.status}`)
  return response.json()
}

/** One shared read per key while it's fresh; a failed read is never cached. */
const cache = new Map<string, { at: number; value: Promise<unknown> }>()
function cached<T>(key: string, ttlMs: number, read: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>
  const value = read()
  value.catch(() => cache.delete(key))
  cache.set(key, { at: Date.now(), value })
  if (cache.size > 500) cache.delete(cache.keys().next().value as string)
  return value
}

/** The events for a view, a category and (optionally) a search, open ones only. */
export function listBets(input: { view: BetView; category?: BetCategory; q?: string }): Promise<BetEvent[]> {
  const q = input.q?.trim()
  const key = `list:${input.view}:${input.category ?? ''}:${q ?? ''}`
  return cached(key, BETS.listTtlMs, async () => {
    if (q) {
      const params = new URLSearchParams({
        q,
        limit_per_type: String(BETS.pageSize),
        events_status: 'active',
      })
      const body = (await getJson(`${GAMMA}/public-search?${params}`)) as { events?: unknown[] }
      return (body.events ?? []).map((e) => toEvent(e)).filter((e): e is BetEvent => e !== null && !e.closed)
    }
    const params = new URLSearchParams({ limit: String(BETS.pageSize), closed: 'false', active: 'true' })
    if (input.category) params.set('tag_slug', input.category)
    if (input.view === 'trending') {
      params.set('order', 'volume24hr')
      params.set('ascending', 'false')
    } else if (input.view === 'ending') {
      params.set('order', 'endDate')
      params.set('ascending', 'true')
      params.set('end_date_min', new Date().toISOString())
    } else {
      params.set('order', 'startDate')
      params.set('ascending', 'false')
    }
    const body = (await getJson(`${GAMMA}/events?${params}`)) as unknown[]
    return body.map((e) => toEvent(e)).filter((e): e is BetEvent => e !== null)
  })
}

/** One event by its slug (with every open market), or null when Polymarket doesn't have it. */
export function betEvent(slug: string): Promise<BetEvent | null> {
  return cached(`event:${slug}`, BETS.eventTtlMs, async () => {
    const response = await fetch(`${GAMMA}/events/slug/${encodeURIComponent(slug)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`Polymarket answered ${response.status}`)
    return toEvent(await response.json(), true)
  })
}

/** The market that trades this token, from its event (for a bet's checks: open, taking orders, sizes). */
export async function betMarketOf(
  slug: string,
  tokenId: string,
): Promise<{ event: BetEvent; market: BetMarket } | null> {
  const event = await betEvent(slug)
  const market = event?.markets.find((m) => m.outcomes.some((o) => o.tokenId === tokenId))
  return event && market ? { event, market } : null
}

const BookSchema = z.object({
  asks: z.array(z.object({ price: z.coerce.number(), size: z.coerce.number() })).default([]),
})

/**
 * What `usd` buys of an outcome right now: walk the asks from the cheapest
 * up until the dollars are spent. Null when the book can't take it all (a
 * market bet there would fill only part).
 */
export async function betQuote(tokenId: string, usd: number): Promise<BetQuote | null> {
  const book = BookSchema.parse(await getJson(`${CLOB}/book?token_id=${encodeURIComponent(tokenId)}`))
  return fillFromAsks(book.asks, usd)
}

/** The asks (any order) that `usd` takes, cheapest first. */
export function fillFromAsks(levels: { price: number; size: number }[], usd: number): BetQuote | null {
  const asks = levels.filter((a) => a.price > 0 && a.size > 0).sort((a, b) => a.price - b.price)
  let left = usd
  let shares = 0
  for (const ask of asks) {
    const cost = ask.price * ask.size
    if (cost >= left) {
      shares += left / ask.price
      return { shares, avgPrice: usd / shares, worstPrice: ask.price }
    }
    left -= cost
    shares += ask.size
  }
  return null
}

/** A market's question and its event, by condition id (open orders name only the condition). */
const MarketRefSchema = z.object({
  conditionId: z.string(),
  question: z.string(),
  events: z
    .array(z.object({ slug: z.string() }))
    .optional()
    .nullable(),
})
const refs = new Map<string, { question: string; slug: string | null }>()

export async function betMarketRefs(
  conditionIds: string[],
): Promise<Map<string, { question: string; slug: string | null }>> {
  const missing = [...new Set(conditionIds)].filter((id) => !refs.has(id))
  if (missing.length) {
    const params = new URLSearchParams()
    for (const id of missing.slice(0, 50)) params.append('condition_ids', id)
    const body = (await getJson(`${GAMMA}/markets?${params}`)) as unknown[]
    for (const raw of body) {
      const m = MarketRefSchema.safeParse(raw)
      if (m.success)
        refs.set(m.data.conditionId, { question: m.data.question, slug: m.data.events?.[0]?.slug ?? null })
    }
    // A question never changes; keep the map from growing without end.
    while (refs.size > 2_000) refs.delete(refs.keys().next().value as string)
  }
  return new Map(conditionIds.flatMap((id) => (refs.has(id) ? [[id, refs.get(id)!] as const] : [])))
}

/** An outcome's price over a range (oldest first). */
export function betHistory(tokenId: string, range: BetChartRange): Promise<BetPoint[]> {
  const { interval, fidelity } = BET_CHART[range]
  return cached(`history:${tokenId}:${range}`, BETS.historyTtlMs, async () => {
    const params = new URLSearchParams({ market: tokenId, interval, fidelity: String(fidelity) })
    const body = (await getJson(`${CLOB}/prices-history?${params}`)) as {
      history?: { t: number; p: number }[]
    }
    return (body.history ?? [])
      .filter((h) => Number.isFinite(h.t) && Number.isFinite(h.p))
      .map((h) => ({ t: h.t * 1000, p: h.p }))
  })
}
