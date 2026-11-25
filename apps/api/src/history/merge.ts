import { HISTORY, type HistoryRange, type SeriesPoint } from '@soba/core'

/**
 * Pure helpers that put several apps' histories on one time grid, so they can
 * be summed into a portfolio total and drawn as one chart.
 */

/**
 * Grid times for a range ending now: evenly spaced steps, plus "now" itself as
 * the last point. `all` starts at the oldest data (within its span).
 */
export function gridFor(range: HistoryRange, now: number, oldest: number | null): number[] {
  const { spanMs, stepMs } = HISTORY.ranges[range]
  let start = now - spanMs
  if (range === 'all' && oldest !== null) start = Math.max(start, oldest)
  const t: number[] = []
  for (let x = Math.ceil(start / stepMs) * stepMs; x < now; x += stepMs) t.push(x)
  t.push(now)
  return t
}

/** Several series for one app (venue history + recorded points), as one sorted series. */
export function mergeSeries(...series: SeriesPoint[][]): SeriesPoint[] {
  const all = series.flat().filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v))
  all.sort((a, b) => a[0] - b[0])
  const out: SeriesPoint[] = []
  for (const point of all) {
    const last = out[out.length - 1]
    if (last && last[0] === point[0]) out[out.length - 1] = point
    else out.push(point)
  }
  return out
}

/**
 * A sorted series read at each grid time: straight lines between known
 * points, nothing before the first point, the last value held after it.
 */
export function onGrid(points: SeriesPoint[], t: number[]): (number | null)[] {
  const out: (number | null)[] = []
  let i = 0
  for (const x of t) {
    while (i < points.length && points[i]![0] <= x) i++
    const before = points[i - 1]
    const after = points[i]
    if (!before) out.push(null)
    else if (!after) out.push(before[1])
    else {
      const share = (x - before[0]) / (after[0] - before[0])
      out.push(before[1] + (after[1] - before[1]) * share)
    }
  }
  return out
}

/** Shift a column so it starts at 0 where it first has a value (PnL over the range). */
export function rebase(values: (number | null)[]): (number | null)[] {
  const first = values.find((v) => v !== null)
  if (first === undefined || first === null) return values.map(() => null)
  return values.map((v) => (v === null ? null : v - first))
}

/**
 * Add columns point by point. A point with no data anywhere stays empty. With
 * `complete`, a point stays empty unless every column has data there: a total
 * value that silently left out an app would jump when that app's history begins.
 */
export function sumColumns(
  columns: (number | null)[][],
  length: number,
  options: { complete?: boolean } = {},
): (number | null)[] {
  const out: (number | null)[] = []
  for (let i = 0; i < length; i++) {
    let sum: number | null = null
    let missing = false
    for (const column of columns) {
      const v = column[i]
      if (v !== null && v !== undefined) sum = (sum ?? 0) + v
      else missing = true
    }
    out.push(options.complete && missing ? null : sum)
  }
  return out
}

/**
 * PnL over the range and its share of the money it was earned on: the value
 * now minus the PnL (deposits and withdrawals during the range don't count as
 * returns this way).
 */
export function rangeChange(
  value: (number | null)[],
  pnl: (number | null)[],
): { usd: number | null; pct: number | null } {
  const lastPnl = [...pnl].reverse().find((v) => v !== null) ?? null
  const lastValue = [...value].reverse().find((v) => v !== null) ?? null
  if (lastPnl === null) return { usd: null, pct: null }
  const base = lastValue === null ? null : lastValue - lastPnl
  return { usd: lastPnl, pct: base !== null && base > 0 ? lastPnl / base : null }
}
