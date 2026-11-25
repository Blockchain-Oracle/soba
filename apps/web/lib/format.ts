/** Money and change for the website (the lens has its own, shorter formats in glass-format). */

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
  return value >= 0 ? `+${text}` : `−${text}`
}

/** +2.31% / −0.84% from a fraction. */
export function signedPercent(fraction: number, digits = 2): string {
  const text = `${Math.abs(fraction * 100).toFixed(digits)}%`
  return fraction >= 0 ? `+${text}` : `−${text}`
}

/** $1.2M / $340K / $12,345: for tight spaces. */
export function compactMoney(value: number): string {
  const abs = Math.abs(value)
  const sign = value < 0 ? '−' : ''
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`
  if (abs >= 10_000) return `${sign}$${Math.round(abs / 1_000)}K`
  return money(value)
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

/** "14:47": a time later today (when a mute ends). */
export function clock(at: number): string {
  return new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
