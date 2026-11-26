import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../env'
import type { Position, PredictionAction, PredictionPosition, VenueAction } from '../venues/types'
import type { TradeOrder } from './orders'

/**
 * Server-owned plans (final spec, "Bind the visible review to a server-owned
 * plan id/version"). Every read-back's terms are sealed by the server when the
 * card is built: an HMAC over the action, the terms and the time issued. The
 * lens carries the sealed plan and sends it back with the tap; the server
 * runs only a plan it issued, for that action, within its lifetime, and only
 * if the position still matches it exactly. Nothing is stored and the review
 * stays local.
 */
const PLAN_TTL_MS = 15 * 60_000
const SEAL = '~'

function mac(payload: string): string {
  return createHmac('sha256', env.BETTER_AUTH_SECRET).update(payload).digest('base64url').slice(0, 32)
}

/** A plan's terms, sealed for one action at one time. */
export function sealTerms(actionId: string, body: string, now = Date.now()): string {
  const payload = JSON.stringify({ a: actionId, t: now, b: body })
  return `${payload}${SEAL}${mac(payload)}`
}

/** The plan's terms, when the seal is the server's, for this action, and still fresh; otherwise null. */
export function unsealTerms(actionId: string, sealed: string | undefined, now = Date.now()): string | null {
  if (!sealed) return null
  const at = sealed.lastIndexOf(SEAL)
  if (at < 0) return null
  const payload = sealed.slice(0, at)
  const given = Buffer.from(sealed.slice(at + 1))
  const want = Buffer.from(mac(payload))
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null
  try {
    const plan = JSON.parse(payload) as { a?: string; t?: number; b?: string }
    if (plan.a !== actionId || typeof plan.t !== 'number' || typeof plan.b !== 'string') return null
    if (now - plan.t > PLAN_TTL_MS || plan.t > now + 60_000) return null
    return plan.b
  } catch {
    return null
  }
}

/**
 * Reviewed terms (final spec, "Reviewed terms and re-plan tolerance"). A
 * read-back shows exact terms: the quantity a close sends at the venue's own
 * precision, the trigger and quantity a stop protects, the stop a removal
 * removes, the shares a bet sells, the positions a bulk action covers. The tap
 * approves those, not whatever the deck holds a moment later:
 *
 *   - quantities are normalized to the venue's precision before they're shown,
 *     and must be identical at the tap (no tolerance);
 *   - account, coin, side, operation, the stop being replaced and the set of
 *     positions must match;
 *   - a reviewed stop or target price is kept as shown while it is still on the
 *     safe side of the market (market drift never moves it silently).
 *
 * Anything else sends nothing and comes back as a new review to read again.
 */

/** Without the venue's precision: digits far finer than any lot size. */
const fine = (n: number) => Number(n.toPrecision(10))

/** A quantity at the venue's precision (Hyperliquid rounds the same way), the number that is sent. */
export function venueSize(p: Pick<Position, 'sizeDecimals'>, qty: number): number {
  return p.sizeDecimals === undefined ? fine(qty) : Number(qty.toFixed(p.sizeDecimals))
}

/**
 * A quantity as the read-back prints it: exactly what is sent, at the venue's
 * precision, never compacted and never rounded to zero ("389.8 NEAR", "0.00031 BTC").
 */
export function showQty(p: Pick<Position, 'sizeDecimals'>, qty: number): string {
  if (p.sizeDecimals !== undefined)
    return qty.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: p.sizeDecimals })
  // Eight significant figures, with as many decimals as that takes: never "0" for a nonzero amount.
  return Number(qty.toPrecision(8)).toLocaleString('en-US', { maximumFractionDigits: 20 })
}

/**
 * A trigger price as the venue takes it, so the review shows what is sent.
 * Hyperliquid keeps five significant figures and at most 6 − szDecimals
 * decimals (whole numbers always pass); elsewhere, the review's own rounding.
 */
export function venuePrice(p: Pick<Position, 'venue' | 'sizeDecimals'>, px: number): number {
  if (p.venue !== 'hyperliquid' || p.sizeDecimals === undefined) return reviewPrice(px)
  if (Number.isInteger(px)) return px
  return Number(Number(px.toPrecision(5)).toFixed(Math.max(0, 6 - p.sizeDecimals)))
}

/** A venue price as the read-back prints it: every digit that is sent ("$61,123", "$3.0412"). */
export function showPrice(px: number): string {
  return `$${px.toLocaleString('en-US', { maximumFractionDigits: 8 })}`
}

/** A price as the read-back prints it, so what's shown is what's sent: 58,920 · 3,061.5 · 3.04 · 0.4123. */
export function reviewPrice(value: number): number {
  const abs = Math.abs(value)
  const digits = abs >= 1_000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : 4
  return Number(value.toFixed(digits))
}

/** The quantity a close sends now: the whole position, or a part at venue precision (0 when too small to split). */
export function closeSize(p: Position, percent: number): number {
  return percent >= 100 ? venueSize(p, p.size) : venueSize(p, (p.size * percent) / 100)
}

/** Where a stop (against the position) or a target (in its favour) triggers, from the mark now. */
export function triggerPrice(p: Position, kind: 'stop' | 'target', distancePct: number): number {
  const below = (p.side === 'long') === (kind === 'stop')
  return venuePrice(p, p.markPrice * (below ? 1 - distancePct / 100 : 1 + distancePct / 100))
}

/**
 * A position action with its exact terms filled in: the size a close sends;
 * the trigger and protected size of a stop or target (reviewed ones kept);
 * the stop or target a removal removes.
 */
export function concreteAction(p: Position, action: VenueAction): VenueAction {
  switch (action.kind) {
    case 'close':
      return { ...action, size: closeSize(p, action.percent) }
    case 'stop':
    case 'target':
      return {
        ...action,
        price: action.price ?? triggerPrice(p, action.kind, action.distancePct),
        size: action.size ?? venueSize(p, p.size),
      }
    case 'clearStop':
      return { ...action, price: action.price ?? p.stopPrice ?? undefined }
    case 'clearTarget':
      return { ...action, price: action.price ?? p.takeProfitPrice ?? undefined }
    default:
      return action
  }
}

/** A trigger still on the safe side of the mark: a long's stop below it, its target above. */
function stillValid(p: Position, kind: 'stop' | 'target', price: number): boolean {
  const below = (p.side === 'long') === (kind === 'stop')
  return below ? price < p.markPrice : price > p.markPrice
}

/** What a position action's terms are, as the lens carries them back. */
interface PositionTerms {
  /** The position's size when reviewed, at venue precision: a fill since then is a different approval. */
  held: number
  /** What it closes (close) or protects (stop, target). */
  size?: number
  /** The trigger it sets (stop, target). */
  price?: number
  /** The stop or target it replaces or removes, if any. */
  had?: number | null
}

export function positionTerms(p: Position, action: VenueAction): string {
  const a = concreteAction(p, action)
  const terms: PositionTerms = { held: venueSize(p, p.size) }
  if (a.kind === 'close') terms.size = a.size
  if (a.kind === 'stop' || a.kind === 'target') {
    terms.price = a.price
    terms.size = a.size
  }
  if (a.kind === 'stop' || a.kind === 'clearStop') terms.had = p.stopPrice
  if (a.kind === 'target' || a.kind === 'clearTarget') terms.had = p.takeProfitPrice
  return JSON.stringify(terms)
}

function parse<T>(raw: string | undefined): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/**
 * The action to run for a lens tap that carried these terms, or null when the
 * position moved under the review (it filled, its stop changed, the trigger
 * would now fire at once) or the tap carried no terms at all.
 */
export function checkPositionTerms(
  p: Position,
  action: VenueAction,
  raw: string | undefined,
): VenueAction | null {
  const terms = parse<PositionTerms>(raw)
  if (!terms || terms.held !== venueSize(p, p.size)) return null
  const now = concreteAction(p, action)
  const had = action.kind === 'stop' || action.kind === 'clearStop' ? p.stopPrice : p.takeProfitPrice
  if ('had' in terms && (terms.had ?? null) !== had) return null
  if (now.kind === 'close') return terms.size === now.size && (now.size ?? 0) > 0 ? now : null
  if (now.kind === 'stop' || now.kind === 'target') {
    if (typeof terms.price !== 'number' || !stillValid(p, now.kind, terms.price)) return null
    if (terms.size !== now.size) return null
    return { ...now, price: terms.price }
  }
  return now
}

/**
 * A held review (voice, a shortcut step, a bulk member) against the position
 * now: the same quantity, the same stop being replaced, a trigger still valid.
 */
export function stillReviewed(p: Position, action: VenueAction): boolean {
  if (action.kind === 'close')
    return action.size === undefined || action.size === closeSize(p, action.percent)
  if (action.kind === 'stop' || action.kind === 'target') {
    if (action.size !== undefined && action.size !== venueSize(p, p.size)) return false
    return action.price === undefined || stillValid(p, action.kind, action.price)
  }
  if (action.kind === 'clearStop') return action.price === undefined || action.price === p.stopPrice
  if (action.kind === 'clearTarget') return action.price === undefined || action.price === p.takeProfitPrice
  return true
}

/** One position a bulk action covers, as reviewed. */
interface BulkMember {
  c: string
  i: string
  s: 'long' | 'short'
  held: number
  price?: number
}

export function bulkTerms(plan: { position: Position; action: VenueAction }[]): string {
  return JSON.stringify(
    plan.map(({ position: p, action }): BulkMember => {
      const a = concreteAction(p, action)
      return {
        c: p.connectionId,
        i: p.instrument,
        s: p.side,
        held: venueSize(p, p.size),
        ...(a.kind === 'stop' ? { price: a.price } : {}),
      }
    }),
  )
}

/**
 * The bulk plan to run, frozen to the reviewed set: the same positions (no
 * more, no fewer), the same sizes, each stop at its reviewed price and size.
 * Null when the set changed or the tap carried no terms.
 */
export function checkBulkTerms<T extends { position: Position; action: VenueAction }>(
  plan: T[],
  raw: string | undefined,
): T[] | null {
  const members = parse<BulkMember[]>(raw)
  if (!Array.isArray(members) || members.length !== plan.length) return null
  // Exactly the reviewed set: each position once, every one of them (no repeats standing in for another).
  const key = (c: string, i: string, s: string) => `${c}|${i}|${s}`
  const keys = new Set(members.map((m) => key(m.c, m.i, m.s)))
  if (keys.size !== members.length) return null
  if (!plan.every((x) => keys.has(key(x.position.connectionId, x.position.instrument, x.position.side))))
    return null
  const out: T[] = []
  for (const m of members) {
    const item = plan.find(
      (x) => x.position.connectionId === m.c && x.position.instrument === m.i && x.position.side === m.s,
    )
    if (!item || venueSize(item.position, item.position.size) !== m.held) return null
    const a = concreteAction(item.position, item.action)
    if (a.kind === 'stop') {
      if (typeof m.price !== 'number' || !stillValid(item.position, 'stop', m.price)) return null
      out.push({ ...item, action: { ...a, price: m.price } })
    } else out.push({ ...item, action: a })
  }
  return out
}

/** A bet sale or purchase with its exact shares filled in (a sale at two-decimal shares, as Polymarket takes it). */
export function concreteBet(b: PredictionPosition, action: PredictionAction): PredictionAction {
  if (action.kind !== 'sell') return action
  const raw = action.percent >= 100 ? b.shares : b.shares * (action.percent / 100)
  return { ...action, shares: action.shares ?? Math.floor(raw * 100) / 100 }
}

/** A bet action's reviewed terms: the shares it sells, or the dollars it spends. */
export function betTerms(b: PredictionPosition, action: PredictionAction): string {
  const a = concreteBet(b, action)
  return JSON.stringify(a.kind === 'sell' ? { shares: a.shares, held: b.shares } : { usd: a.usd })
}

/** A held bet review (voice, a shortcut) against the holding now: the same shares when it named them. */
export function betStillReviewed(b: PredictionPosition, action: PredictionAction): boolean {
  if (action.kind !== 'sell' || action.shares === undefined) return true
  const now = concreteBet(b, { ...action, shares: undefined })
  return now.kind === 'sell' && now.shares === action.shares
}

/** The bet action to run for a lens tap with these terms, or null when the holding changed. */
export function checkBetTerms(
  b: PredictionPosition,
  action: PredictionAction,
  raw: string | undefined,
): PredictionAction | null {
  const terms = parse<{ shares?: number; held?: number; usd?: number }>(raw)
  if (!terms) return null
  const now = concreteBet(b, { ...action, ...(action.kind === 'sell' ? { shares: undefined } : {}) })
  if (now.kind === 'sell') return terms.held === b.shares && terms.shares === now.shares ? now : null
  return terms.usd === now.usd ? now : null
}

/**
 * A proposal's orders against the same proposal planned again at the tap:
 * every step the same operation on the same target, the same quantities
 * (closed, protected, sold), the same stop or target being replaced. Stops and
 * targets keep the reviewed price while it's still valid. Returns the orders
 * to run (the reviewed ones), or null when the terms changed.
 */
export function checkProposalOrders(
  reviewed: TradeOrder[],
  fresh: TradeOrder[],
  positionOf: (connectionId: string, instrument: string, side: string) => Position | undefined,
): TradeOrder[] | null {
  if (reviewed.length !== fresh.length) return null
  for (let i = 0; i < reviewed.length; i++) {
    const a = reviewed[i]!
    const b = fresh[i]!
    if (a.kind !== b.kind || a.connectionId !== b.connectionId) return null
    if (a.kind === 'venue' && b.kind === 'venue') {
      const x = a.action
      const y = b.action
      if (x.kind !== y.kind || x.instrument !== y.instrument || x.side !== y.side) return null
      if (x.kind === 'close' && y.kind === 'close' && x.size !== y.size) return null
      if (x.kind === 'margin' && y.kind === 'margin' && x.deltaUsd !== y.deltaUsd) return null
      if ((x.kind === 'stop' || x.kind === 'target') && (y.kind === 'stop' || y.kind === 'target')) {
        if (x.size !== y.size) return null
        const p = positionOf(a.connectionId, x.instrument, x.side)
        if (x.price !== undefined && (!p || !stillValid(p, x.kind, x.price))) return null
      }
      if ((x.kind === 'clearStop' || x.kind === 'clearTarget') && y.kind === x.kind && x.price !== y.price)
        return null
    } else if (a.kind === 'prediction' && b.kind === 'prediction') {
      if (JSON.stringify(a.action) !== JSON.stringify(b.action)) return null
    } else if (JSON.stringify(stripQuotes(a)) !== JSON.stringify(stripQuotes(b))) return null
  }
  return reviewed
}

/** Orders compared by what they do, not by the quote they were priced at. */
function stripQuotes(order: TradeOrder): unknown {
  if (order.kind === 'cancel') return { kind: order.kind, id: order.order.orderId }
  if (order.kind === 'swap') return order.order
  if (order.kind === 'transfer') return order.order
  return order
}

/** A position as a step will leave it, for checking the steps after it before anything is sent. */
export function afterStep(p: Position, action: VenueAction): Position {
  switch (action.kind) {
    case 'clearStop':
      return { ...p, stopPrice: null, fullPositionStop: undefined, protectionBeforeLiquidation: undefined }
    case 'clearTarget':
      return { ...p, takeProfitPrice: null }
    case 'stop':
      return {
        ...p,
        stopPrice: action.price ?? p.stopPrice,
        fullPositionStop: undefined,
        protectionBeforeLiquidation: undefined,
      }
    case 'target':
      return { ...p, takeProfitPrice: action.price ?? p.takeProfitPrice }
    case 'close':
      return { ...p, size: action.percent >= 100 ? 0 : Math.max(0, p.size - (action.size ?? 0)) }
    default:
      return p
  }
}
