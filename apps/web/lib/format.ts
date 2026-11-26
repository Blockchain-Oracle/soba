/** Money and change for the website (the lens has its own, shorter formats in glass-format). */

import { formatMarketPrice } from '@soba/glass-format'

const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const usd2 = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** $12,345 for large amounts, $12.34 for small ones. */
export function money(value: number): string {
  return Math.abs(value) >= 1_000 ? usd0.format(value) : usd2.format(value)
}

/** +$1,234 / −$12.30 (a real minus sign). */
export function signedMoney(value: number): string {
  const text = money(Math.abs(value))
  // Under half a cent rounds to $0.00: no sign on nothing.
  if (Math.abs(value) < 0.005) return text
  return value >= 0 ? `+${text}` : `−${text}`
}

/** +2.31% / −0.84% from a fraction. */
export function signedPercent(fraction: number, digits = 2): string {
  const text = `${Math.abs(fraction * 100).toFixed(digits)}%`
  if (Math.abs(fraction * 100) < 0.5 * 10 ** -digits) return text
  return fraction >= 0 ? `+${text}` : `−${text}`
}

/** $1.2M / $340K / $12,345: for tight spaces. */
export function compactMoney(value: number): string {
  const abs = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`
  if (abs >= 100_000) return `${sign}$${Math.round(abs / 1_000)}K`
  if (abs >= 10_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`
  return money(value)
}

/** +$1.2M / −$340K / +$12.30: a change in tight spaces. */
export function signedCompactMoney(value: number): string {
  const text = compactMoney(Math.abs(value))
  return value >= 0 ? `+${text}` : `−${text}`
}

/** "just now", "2 min ago", "3 h ago", "12 Nov". */
export function ago(at: number | string, now = Date.now()): string {
  const t = typeof at === 'string' ? Date.parse(at) : at
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/**
 * A coin's price with sensible precision: $97,120 · $3,061.52 · $0.4123.
 * `exact`: a line someone typed ($1,680.2), shown as typed, never rounded.
 */
export function coinPrice(value: number, exact = false): string {
  if (exact) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 8 })}`
  const abs = Math.abs(value)
  const digits = abs >= 1_000 ? 0 : abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6
  const text = value.toLocaleString('en-US', {
    minimumFractionDigits: Math.min(digits, 2),
    maximumFractionDigits: digits,
  })
  return `$${text}`
}

/**
 * A market price the way Hyperliquid quotes it: five significant figures,
 * always all five (so a column lines up: $1,642.0 beside $1,641.3), never
 * fewer than the whole number, and at most six decimals (Hyperliquid's own
 * cap): $58,648 · $1,646.1 · $2.7800 · $0.002375.
 */
export function marketPrice(value: number, options: { dollar?: boolean } = {}): string {
  const text = formatMarketPrice(value)
  return options.dollar === false ? text : `$${text}`
}

/**
 * A summary's headline and its tail: what follows the last " · " (a fill's
 * dollar value, a market's name) moves to the line under it, so the headline
 * fits on one line. "Bought 0.01 ETH at $1,647 · $15.15" → ["Bought 0.01 ETH at $1,647", "$15.15"].
 */
export function splitSummary(summary: string): [string, string | null] {
  const at = summary.lastIndexOf(' · ')
  return at < 0 ? [summary, null] : [summary.slice(0, at), summary.slice(at + 3)]
}

/** A coin amount short enough for a tight spot: 0.04997 · 22,079 · 167K · 1.60M. */
export function compactQty(size: number): string {
  const abs = Math.abs(size)
  if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(2)}M`
  if (abs >= 100_000) return `${Math.round(abs / 1_000)}K`
  return abs.toLocaleString('en-US', { maximumFractionDigits: abs >= 1 ? 4 : 6 })
}

/** Sizes in a column with one number of decimals, the most any row needs (capped). */
export function sizeDecimals(values: number[], cap = 4): number {
  let most = 0
  for (const v of values) {
    const text = v.toString()
    const dot = text.indexOf('.')
    if (dot >= 0) most = Math.max(most, text.length - dot - 1)
  }
  return Math.min(cap, most)
}

/** "14:47": a time later today (when a mute ends). */
export function clock(at: number): string {
  return new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/**
 * A total of amounts that may not be known yet (an app still on its first
 * read): the known ones added up, or null when none is known, so the page
 * shows "—" rather than claiming $0.
 */
export function sumKnown(values: (number | null | undefined)[]): number | null {
  const known = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  return known.length ? known.reduce((a, b) => a + b, 0) : null
}
