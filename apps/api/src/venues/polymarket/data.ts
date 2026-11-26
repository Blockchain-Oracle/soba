import type { Mode } from '@soba/core'
import { z } from 'zod'
import { USER_AGENT } from '../../net/user-agent'
import type { PredictionPosition } from '../types'

/**
 * Polymarket's public read APIs: positions (Data API v2) and profiles (Gamma).
 * No keys needed. Positions are keyed by the Polymarket account wallet (proxy,
 * Safe or Deposit Wallet), not the wallet that signs.
 */

const DATA_API = 'https://data-api.polymarket.com/v2'
const GAMMA_API = 'https://gamma-api.polymarket.com'
const PAGE_SIZE = 500
/** A trader with more open positions than this sees the largest ones only. */
const MAX_PAGES = 4
const TIMEOUT_MS = 10_000

const num = z.union([z.number(), z.string()]).transform(Number)

/** The v2 fields Sōba uses (snake_case; v1's camelCase routes are retired). */
const PositionRowSchema = z.object({
  proxy_wallet: z.string(),
  token_id: z.string(),
  condition_id: z.string(),
  current_size: num,
  avg_price: num,
  current_price: num,
  current_value: num.optional(),
  redeemable: z.boolean().default(false),
  title: z.string(),
  slug: z.string().default(''),
  event_slug: z.string().nullable().optional(),
  outcome: z.string(),
  end_date: z.string().nullable().optional(),
})
export type PositionRow = z.infer<typeof PositionRowSchema>

const PageSchema = z.object({
  data: z.array(z.unknown()),
  pagination: z.object({ next_cursor: z.string().nullable().optional() }).optional(),
})

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Polymarket answered ${response.status}`)
  return response.json()
}

/** Several watchers of one public account (the demo, a user) share a read this fresh. */
const POSITIONS_SHARE_MS = 20_000
const positionsCache = new Map<string, { at: number; rows: Promise<PositionRow[]> }>()

/** Open positions (including won ones waiting to be redeemed), largest first. */
export function fetchOpenPositions(account: string): Promise<PositionRow[]> {
  const hit = positionsCache.get(account)
  if (hit && Date.now() - hit.at < POSITIONS_SHARE_MS) return hit.rows
  const rows = readOpenPositions(account)
  rows.catch(() => positionsCache.delete(account))
  positionsCache.set(account, { at: Date.now(), rows })
  return rows
}

async function readOpenPositions(account: string): Promise<PositionRow[]> {
  const rows: PositionRow[] = []
  let cursor: string | null = null
  for (let page = 0; page < MAX_PAGES; page++) {
    // No sort parameter: v2 rejects the v1 names, and its default is largest value first.
    const params = new URLSearchParams({ user: account, status: 'OPEN', limit: String(PAGE_SIZE) })
    if (cursor) params.set('cursor', cursor)
    const parsed = PageSchema.safeParse(await getJson(`${DATA_API}/positions?${params}`))
    if (!parsed.success) break
    for (const item of parsed.data.data) {
      const row = PositionRowSchema.safeParse(item)
      // Skip dust and rows the venue reports without a size.
      if (row.success && row.data.current_size > 0) rows.push(row.data)
    }
    cursor = parsed.data.pagination?.next_cursor ?? null
    if (!cursor) break
  }
  return rows
}

const ProfileSchema = z.object({ proxyWallet: z.string().nullable().optional() })

/**
 * The Polymarket account behind an address: a signing wallet maps to its
 * proxy/Safe/Deposit Wallet; an account address maps to itself. Null when
 * Polymarket has no profile for it.
 */
export async function findAccount(address: string): Promise<string | null> {
  const parsed = ProfileSchema.safeParse(
    await getJson(`${GAMMA_API}/public-profile?address=${encodeURIComponent(address)}`),
  )
  const proxy = parsed.success ? parsed.data.proxyWallet : null
  return proxy && /^0x[a-fA-F0-9]{40}$/.test(proxy) ? proxy.toLowerCase() : null
}

/** One position row as Sōba's prediction holding, valued at `price` (live odds when streaming). */
export function toPrediction(
  row: PositionRow,
  ctx: { connectionId: string; mode: Mode; canTrade?: boolean },
  price = row.current_price,
): PredictionPosition {
  const shares = row.current_size
  const costUsd = row.avg_price * shares
  const valueUsd = price * shares
  const pnlUsd = valueUsd - costUsd
  const ends = row.end_date ? Date.parse(row.end_date) : Number.NaN
  return {
    connectionId: ctx.connectionId,
    venue: 'polymarket',
    mode: ctx.mode,
    tokenId: row.token_id,
    conditionId: row.condition_id,
    title: row.title,
    slug: row.slug,
    eventSlug: row.event_slug || null,
    outcome: row.outcome,
    shares,
    avgPrice: row.avg_price,
    price,
    valueUsd,
    costUsd,
    pnlUsd,
    pnlPct: costUsd > 0 ? pnlUsd / costUsd : 0,
    endsAt: Number.isFinite(ends) ? ends : null,
    redeemable: row.redeemable,
    canTrade: ctx.canTrade ?? false,
    asOf: Date.now(),
  }
}

const PnlPointSchema = z.object({ timestamp: z.number(), economic_pnl: num.nullable().optional() })
const PnlSchema = z.object({ data: z.object({ points: z.array(z.unknown()) }) })

/** Polymarket's PnL history windows and how finely each is sampled. */
export const PNL_WINDOWS = {
  '1d': { interval: '1d', fidelity: '1h' },
  '1w': { interval: '1w', fidelity: '1h' },
  '1m': { interval: '1m', fidelity: '1h' },
  all: { interval: 'all', fidelity: '1d' },
} as const

/**
 * The account's all-time PnL over a window ("economic PnL": trades, fees,
 * rebates and rewards), as [ms, usd] points, oldest first. Callers rebase it
 * to read PnL over the window.
 */
export async function fetchPnlHistory(
  account: string,
  window: keyof typeof PNL_WINDOWS,
): Promise<[number, number][]> {
  const { interval, fidelity } = PNL_WINDOWS[window]
  const params = new URLSearchParams({ user: account, interval, fidelity })
  const parsed = PnlSchema.safeParse(await getJson(`${DATA_API}/user-pnl?${params}`))
  if (!parsed.success) return []
  const out: [number, number][] = []
  for (const item of parsed.data.data.points) {
    const point = PnlPointSchema.safeParse(item)
    if (point.success && typeof point.data.economic_pnl === 'number')
      out.push([point.data.timestamp * 1000, point.data.economic_pnl])
  }
  return out
}

const TradeSchema = z.object({
  timestamp: z.number(),
  type: z.literal('TRADE'),
  size: num,
  usdc_size: num.optional(),
  price: num,
  side: z.enum(['BUY', 'SELL']),
  token_id: z.string(),
  transaction_hash: z.string(),
  title: z.string(),
  outcome: z.string(),
})
export type TradeRow = z.infer<typeof TradeSchema>

/** The account's latest trades (newest first), from anywhere: Polymarket's app, a bot, Sōba. */
export async function fetchRecentTrades(account: string, limit = 50): Promise<TradeRow[]> {
  const params = new URLSearchParams({ user: account, type: 'TRADE', limit: String(limit) })
  const parsed = PageSchema.safeParse(await getJson(`${DATA_API}/activity?${params}`))
  if (!parsed.success) return []
  const out: TradeRow[] = []
  for (const item of parsed.data.data) {
    const row = TradeSchema.safeParse(item)
    if (row.success) out.push(row.data)
  }
  return out
}
