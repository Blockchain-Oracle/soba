import { formatUsd, type Portfolio } from '@soba/core'
import { signedUsd } from '@soba/glass-format'
import type { ConnectionRow } from '../connections/repo'
import { portfolioHistory } from '../history/history'

/**
 * The day so far, worked out once for every surface (R6-11): the lens's Home
 * header, "how am I doing" by voice, the website's Ask and Telegram's Today
 * all read this, so they never disagree. The change is the day's PnL from
 * history (a deposit isn't a gain), and only when every app has a value now:
 * a missing one would read as a loss.
 */

export interface DayFigures {
  worthUsd: number | null
  todayUsd: number | null
  /** Percent, like 1.2 for +1.2%. */
  todayPct: number | null
  /** The day's values, oldest first, for a picture of it. */
  day: (number | null)[]
  /** The day's P/L, oldest first, and when each point was (epoch ms): the lens's day arc. */
  pnl: (number | null)[]
  times: number[]
}

export async function readDay(input: {
  portfolio: Portfolio
  connections: ConnectionRow[]
  live?: Map<string, number | null>
  /** Draw without the day's change rather than wait longer than this for history. */
  waitMs?: number
}): Promise<DayFigures> {
  const { portfolio } = input
  const reading = portfolioHistory({
    connections: input.connections,
    mode: portfolio.mode,
    range: '1d',
    live: input.live,
  }).catch(() => null)
  const history =
    input.waitMs === undefined
      ? await reading
      : await Promise.race([
          reading,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), input.waitMs)),
        ])
  const complete = portfolio.connections.every((c) => c.valueUsd !== null)
  const change = complete ? history?.change : undefined
  return {
    worthUsd: portfolio.totals.valueUsd,
    todayUsd: change?.usd ?? null,
    todayPct: change?.pct == null ? null : change.pct * 100,
    day: history?.value ?? [],
    pnl: history?.pnl ?? [],
    times: history?.t ?? [],
  }
}

/** The day in two short lines, the same on the lens, the website and Telegram. */
export function dayLines(d: DayFigures, portfolio: Portfolio): [string, string] {
  if (portfolio.connections.length === 0) return ['No apps connected yet', 'Connect one on the website']
  if (d.worthUsd === null) return ['Still reading your apps', 'Ask again in a moment']
  const worth = `Worth ${formatUsd(d.worthUsd)}, open ${signedUsd(portfolio.totals.pnlUsd)}`
  if (d.todayUsd === null) return ['Today’s change isn’t in yet', worth]
  const pct =
    d.todayPct === null ? '' : ` (${d.todayPct >= 0 ? '+' : '-'}${Math.abs(d.todayPct).toFixed(1)}%)`
  return [`Today ${signedUsd(d.todayUsd)}${pct}`, worth]
}
