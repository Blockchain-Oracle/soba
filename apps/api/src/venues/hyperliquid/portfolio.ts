import type { PortfolioResponse } from '@nktkas/hyperliquid/api/info'
import type { Mode, SeriesPoint } from '@soba/core'
import { info } from './clients'

/**
 * Hyperliquid's own account history and total value (`portfolio`). Its last
 * point is the account's value right now, counted Hyperliquid's way for every
 * account kind: classic (perps + spot), unified, or portfolio margin. In a
 * unified account spot USDC also backs perps, so adding the two would count
 * the same dollars twice.
 */

type Period = 'day' | 'week' | 'month' | 'allTime'

export interface HyperliquidHistory {
  value: SeriesPoint[]
  pnl: SeriesPoint[]
}

/** One answer serves every caller for this long (it carries all periods at once). */
const CACHE_MS = 30_000
const cache = new Map<string, { at: number; data: Promise<PortfolioResponse> }>()

function portfolio(mode: Mode, user: string): Promise<PortfolioResponse> {
  const key = `${mode}:${user.toLowerCase()}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data
  const data = info[mode].portfolio({ user: user as `0x${string}` })
  data.catch(() => cache.delete(key))
  cache.set(key, { at: Date.now(), data })
  return data
}

const toSeries = (rows: [number, string][]): SeriesPoint[] =>
  rows.map(([t, v]) => [t, Number(v)] as SeriesPoint).filter(([, v]) => Number.isFinite(v))

export async function hyperliquidHistory(
  mode: Mode,
  user: string,
  period: Period,
): Promise<HyperliquidHistory> {
  const periods = await portfolio(mode, user)
  const entry = periods.find(([name]) => name === period)?.[1]
  if (!entry) return { value: [], pnl: [] }
  return { value: toSeries(entry.accountValueHistory), pnl: toSeries(entry.pnlHistory) }
}

/** The account's total value now, as Hyperliquid counts it, and the perp value at that moment. */
export async function hyperliquidTotal(
  mode: Mode,
  user: string,
): Promise<{ totalUsd: number; perpUsd: number; at: number } | null> {
  const periods = await portfolio(mode, user)
  const total = periods.find(([name]) => name === 'day')?.[1].accountValueHistory.at(-1)
  const perp = periods.find(([name]) => name === 'perpDay')?.[1].accountValueHistory.at(-1)
  if (!total || !perp) return null
  return { totalUsd: Number(total[1]), perpUsd: Number(perp[1]), at: total[0] }
}
