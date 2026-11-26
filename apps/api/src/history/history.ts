import {
  type ConnectionHistory,
  HISTORY,
  type HistoryRange,
  type Mode,
  type PortfolioHistory,
  type SeriesPoint,
  supportsNetwork,
} from '@soba/core'
import type { ConnectionRow } from '../connections/repo'
import { hyperliquidHistory } from '../venues/hyperliquid/portfolio'
import { fetchPnlHistory } from '../venues/polymarket/data'
import { gridFor, mergeSeries, onGrid, rangeChange, rebase, sumColumns } from './merge'
import { readValues } from './store'

/** Venue history that comes ready-made (rather than recorded by Sōba). */
interface VenueSeries {
  value: SeriesPoint[]
  pnl: SeriesPoint[] | null
}

const HL_PERIOD = { '1d': 'day', '1w': 'week', '1m': 'month', all: 'allTime' } as const

/** Polymarket's PnL history moves hourly; one read serves everyone for a few minutes. */
const PNL_CACHE_MS = 5 * 60_000
const pnlCache = new Map<string, { at: number; data: Promise<SeriesPoint[]> }>()

function polymarketPnl(account: string, range: HistoryRange): Promise<SeriesPoint[]> {
  const key = `${account}:${range}`
  const hit = pnlCache.get(key)
  if (hit && Date.now() - hit.at < PNL_CACHE_MS) return hit.data
  const data = fetchPnlHistory(account, range)
  data.catch(() => pnlCache.delete(key))
  pnlCache.set(key, { at: Date.now(), data })
  return data
}

async function venueSeries(conn: ConnectionRow, range: HistoryRange): Promise<VenueSeries | null> {
  // The sandbox's paper account isn't at any venue: its history is what Sōba recorded.
  if (conn.meta.paper !== undefined) return null
  try {
    if (conn.venue === 'hyperliquid') {
      const history = await hyperliquidHistory(conn.mode, conn.accountRef, HL_PERIOD[range])
      return { value: history.value, pnl: history.pnl }
    }
    if (conn.venue === 'polymarket') {
      // Polymarket has PnL history but no value history; value comes from Sōba's own records.
      return { value: [], pnl: await polymarketPnl(conn.accountRef, range) }
    }
  } catch (error) {
    console.warn(`[history] ${conn.venue} ${conn.id}: ${String(error).slice(0, 100)}`)
  }
  return null
}

/**
 * Value and PnL over a range for the user's apps in one mode, on one grid.
 * Ready-made venue history (Hyperliquid, Polymarket) is merged with what Sōba
 * recorded; `live` adds the value right now so the chart ends on the same
 * number the dashboard shows.
 */
export async function portfolioHistory(input: {
  connections: ConnectionRow[]
  mode: Mode
  range: HistoryRange
  live?: Map<string, number | null>
  now?: number
}): Promise<PortfolioHistory> {
  const now = input.now ?? Date.now()
  const conns = input.connections.filter((c) => c.mode === input.mode && supportsNetwork(c.venue, c.mode))
  const from = now - HISTORY.ranges[input.range].spanMs
  const [recorded, venue] = await Promise.all([
    readValues(
      conns.map((c) => c.id),
      from,
    ),
    Promise.all(conns.map((c) => venueSeries(c, input.range))),
  ])

  const perConn = conns.map((conn, i) => {
    const own: SeriesPoint[] = recorded
      .filter((r) => r.connectionId === conn.id && r.valueUsd !== null)
      .map((r) => [r.at, r.valueUsd as number])
    const liveValue = input.live?.get(conn.id)
    const value = mergeSeries(
      (venue[i]?.value ?? []).filter(([t]) => t >= from),
      own,
      typeof liveValue === 'number' ? [[now, liveValue]] : [],
    )
    const pnl = venue[i]?.pnl?.filter(([t]) => t >= from) ?? null
    return { conn, value, pnl: pnl?.length ? pnl : null }
  })

  const oldest = perConn.reduce<number | null>((min, s) => {
    const first = Math.min(s.value[0]?.[0] ?? Infinity, s.pnl?.[0]?.[0] ?? Infinity)
    return Number.isFinite(first) && (min === null || first < min) ? first : min
  }, null)
  const t = gridFor(input.range, now, oldest)

  const connections: ConnectionHistory[] = perConn.map(({ conn, value, pnl }) => {
    const valueOnGrid = onGrid(value, t)
    return {
      connectionId: conn.id,
      venue: conn.venue,
      value: valueOnGrid,
      pnl: pnl ? rebase(onGrid(pnl, t)) : rebase(valueOnGrid),
      pnlSource: pnl ? 'venue' : 'value-change',
    }
  })
  // Total value only where every app has history; PnL over the range adds up from what each knows.
  const value = sumColumns(
    connections.map((c) => c.value),
    t.length,
    { complete: true },
  )
  const pnl = sumColumns(
    connections.map((c) => c.pnl),
    t.length,
  )
  return { range: input.range, mode: input.mode, t, value, pnl, connections, change: rangeChange(value, pnl) }
}
