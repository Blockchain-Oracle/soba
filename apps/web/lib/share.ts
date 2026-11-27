import { type Mode, type Position, VENUE_IDS, type VenueId } from '@soba/core'

/**
 * A P/L share card (R6-9): what a position did, as a public link that
 * unfurls as an image. Only what the card shows travels in the link (coin,
 * side, leverage, the move, the two prices, the app, the world), never an
 * amount of money or an account.
 */
export interface PnlShare {
  coin: string
  side: 'long' | 'short'
  leverage: number
  /** Return on the margin, in percent. */
  pct: number
  entry: number
  mark: number
  app: VenueId
  mode: Mode
}

const inRange = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max

export function pnlShare(p: Position, app: VenueId, mode: Mode): PnlShare {
  const move = (p.markPrice - p.entryPrice) / p.entryPrice
  return {
    coin: p.symbol,
    side: p.side,
    leverage: Math.max(1, Math.round(p.leverage)),
    pct: move * (p.side === 'long' ? 1 : -1) * Math.max(1, p.leverage) * 100,
    entry: Number(p.entryPrice.toPrecision(6)),
    mark: Number(p.markPrice.toPrecision(6)),
    app,
    mode,
  }
}

export function shareQuery(s: PnlShare): string {
  return new URLSearchParams({
    c: s.coin,
    s: s.side,
    l: String(s.leverage),
    p: s.pct.toFixed(2),
    e: String(s.entry),
    m: String(s.mark),
    a: s.app,
    w: s.mode,
  }).toString()
}

/** The card from a link's query (null when anything is missing or out of range). */
export function parseShare(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
): PnlShare | null {
  const raw =
    params instanceof URLSearchParams
      ? Object.fromEntries(params.entries())
      : Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]))
  const coin = raw.c ?? ''
  const [leverage, pct, entry, mark] = [raw.l, raw.p, raw.e, raw.m].map(Number) as [
    number,
    number,
    number,
    number,
  ]
  if (
    !/^[A-Za-z0-9]{1,12}$/.test(coin) ||
    (raw.s !== 'long' && raw.s !== 'short') ||
    (raw.w !== 'live' && raw.w !== 'test') ||
    !(VENUE_IDS as readonly string[]).includes(raw.a ?? '') ||
    !inRange(leverage, 1, 200) ||
    !inRange(pct, -100_000, 100_000) ||
    !inRange(entry, 1e-12, 1e12) ||
    !inRange(mark, 1e-12, 1e12)
  )
    return null
  return {
    coin: coin.toUpperCase(),
    side: raw.s,
    leverage,
    pct,
    entry,
    mark,
    app: raw.a as VenueId,
    mode: raw.w,
  }
}

export const SHARE_PATH = '/share/pnl'
