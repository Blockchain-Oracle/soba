import type { Mode } from '@soba/core'
import { type Fill, liquidationDistancePct, type Position, type VenueOrder } from '../types'

/**
 * The sandbox's paper account (plan R5-6), as plain data and pure functions:
 * positions priced from live Hyperliquid Mainnet mids, nudged per coin by the
 * visitor's "what if the price moves?" handle. Isolated margin per position,
 * Hyperliquid's taker fee, a fixed maintenance rate. Everything the engine
 * sees (cards, alerts, shortcuts, Results, fills) comes from these numbers.
 */

export const PAPER = {
  /** The account a guest starts with, in USD (cash plus the margin in its seeded positions). */
  startUsd: 10_000,
  /** Hyperliquid's base taker fee. */
  feeRate: 0.00045,
  /** Maintenance margin, as a share of notional (Hyperliquid's is half the initial at max leverage). */
  maintenance: 0.005,
  /** Size decimals until Mainnet's coin list is read (Hyperliquid's szDecimals for the seeded coins). */
  sizeDecimals: { BTC: 5, ETH: 4, SOL: 2 } as Readonly<Record<string, number>>,
  defaultSizeDecimals: 4,
  /** How far the "what if" handle can move a price, either way. */
  maxOffset: 0.3,
} as const

export interface PaperTrigger {
  id: string
  price: number
}

export interface PaperPosition {
  coin: string
  side: 'long' | 'short'
  size: number
  entry: number
  /** Isolated margin held for it, in USD. */
  margin: number
  stop: PaperTrigger | null
  target: PaperTrigger | null
}

export interface PaperState {
  v: 1
  /** Free cash, in USD (not counting the margin held in positions). */
  cash: number
  positions: PaperPosition[]
  /** Per coin, the visitor's nudge as a share of the live price (0.05 = 5% higher). */
  offsets: Record<string, number>
  /** Next order or fill number. */
  seq: number
}

const dir = (side: 'long' | 'short') => (side === 'long' ? 1 : -1)
const round = (n: number, decimals: number) => Number(n.toFixed(decimals))
/** Hyperliquid's szDecimals per coin, from Mainnet's coin list once it's read. */
const listedDecimals = new Map<string, number>()
export function rememberDecimals(decimals: Record<string, number>): void {
  for (const [coin, n] of Object.entries(decimals)) listedDecimals.set(coin, n)
}
export const decimalsOf = (coin: string) =>
  listedDecimals.get(coin) ?? PAPER.sizeDecimals[coin] ?? PAPER.defaultSizeDecimals

/** A coin's paper mark: the live mid, nudged. */
export function paperMark(state: PaperState, coin: string, mid: number): number {
  return mid * (1 + (state.offsets[coin] ?? 0))
}

/**
 * Isolated liquidation: where margin plus the move equals maintenance on the
 * notional at that price. Long: (E·s − M) / (s·(1 − m)); short: (E·s + M) / (s·(1 + m)).
 */
export function paperLiquidation(p: PaperPosition): number {
  const m = PAPER.maintenance
  const liq =
    p.side === 'long'
      ? (p.entry * p.size - p.margin) / (p.size * (1 - m))
      : (p.entry * p.size + p.margin) / (p.size * (1 + m))
  return Math.max(0, liq)
}

/** What it would make or lose at `mark`, before fees. */
export const paperPnl = (p: Pick<PaperPosition, 'entry' | 'side'>, size: number, mark: number) =>
  (mark - p.entry) * size * dir(p.side)

/** The position as every venue reports one (`Position`), at `mark`. */
export function positionAt(
  p: PaperPosition,
  mark: number,
  at: { connectionId: string; mode: Mode; asOf: number },
): Position {
  const pnl = paperPnl(p, p.size, mark)
  const liq = paperLiquidation(p)
  return {
    connectionId: at.connectionId,
    venue: 'hyperliquid',
    mode: at.mode,
    symbol: p.coin,
    instrument: p.coin,
    side: p.side,
    size: p.size,
    sizeDecimals: decimalsOf(p.coin),
    entryPrice: p.entry,
    markPrice: mark,
    unrealizedPnlUsd: pnl,
    returnOnMargin: p.margin > 0 ? pnl / p.margin : 0,
    leverage: (p.entry * p.size) / p.margin,
    marginMode: 'isolated',
    liquidationPrice: liq,
    liquidationDistancePct: liquidationDistancePct(p.side, mark, liq),
    stopPrice: p.stop?.price ?? null,
    takeProfitPrice: p.target?.price ?? null,
    asOf: at.asOf,
  }
}

/** Its stop and target as waiting orders (protective, reduce-only), so a fired one is named. */
export function ordersOf(
  state: PaperState,
  at: { connectionId: string; mode: Mode; asOf: number },
): VenueOrder[] {
  return state.positions.flatMap((p) =>
    (['stop', 'target'] as const).flatMap((kind) => {
      const t = p[kind]
      if (!t) return []
      return [
        {
          connectionId: at.connectionId,
          venue: 'hyperliquid' as const,
          mode: at.mode,
          orderId: t.id,
          symbol: p.coin,
          instrument: p.coin,
          side: p.side === 'long' ? ('sell' as const) : ('buy' as const),
          kind,
          price: null,
          triggerPrice: t.price,
          size: p.size,
          reduceOnly: true,
          placedAt: at.asOf,
        },
      ]
    }),
  )
}

/** Equity: free cash plus every position's margin and open P/L at its mark. */
export function paperEquity(state: PaperState, marks: Record<string, number>): number {
  return state.positions.reduce(
    (sum, p) => sum + p.margin + paperPnl(p, p.size, marks[p.coin] ?? p.entry),
    state.cash,
  )
}

/** A fill, as the venue would report it: what it did to the position, its P/L and fee. */
export interface PaperFill {
  id: string
  coin: string
  side: 'buy' | 'sell'
  size: number
  price: number
  effect: Fill['effect']
  positionSide: 'long' | 'short'
  closedPnlUsd?: number
  feeUsd: number
}

const nextId = (state: PaperState) => `paper-${++state.seq}`

/**
 * Close `size` of a position at `price` (all of it when size ≥ what's held).
 * Margin comes back in proportion, plus the P/L, less the fee. Mutates `state`.
 */
export function paperClose(
  state: PaperState,
  coin: string,
  side: 'long' | 'short',
  size: number,
  price: number,
): PaperFill | null {
  const p = state.positions.find((x) => x.coin === coin && x.side === side)
  if (!p || size <= 0) return null
  const qty = Math.min(size, p.size)
  const whole = p.size - qty < 10 ** -decimalsOf(coin) / 2
  const share = whole ? 1 : qty / p.size
  const pnl = paperPnl(p, qty, price)
  const fee = price * qty * PAPER.feeRate
  const released = p.margin * share
  state.cash += released + pnl - fee
  if (whole) state.positions = state.positions.filter((x) => x !== p)
  else {
    p.size = round(p.size - qty, decimalsOf(coin))
    p.margin -= released
  }
  return {
    id: nextId(state),
    coin,
    side: side === 'long' ? 'sell' : 'buy',
    size: qty,
    price,
    effect: whole ? 'closed' : 'reduced',
    positionSide: side,
    closedPnlUsd: pnl,
    feeUsd: fee,
  }
}

/**
 * Open (or add to) a position with `sizeUsd` of notional at `leverage`, at
 * `price`. Null with the reason when it can't: not enough cash, or the
 * opposite side is open (close that first). Mutates `state`.
 */
export function paperOpen(
  state: PaperState,
  coin: string,
  side: 'long' | 'short',
  sizeUsd: number,
  leverage: number,
  price: number,
): { fill: PaperFill } | { refused: string } {
  if (state.positions.some((x) => x.coin === coin && x.side !== side))
    return { refused: `Close your ${coin} ${side === 'long' ? 'short' : 'long'} first` }
  const size = round(sizeUsd / price, decimalsOf(coin))
  if (size <= 0) return { refused: 'That size rounds to nothing' }
  const margin = (size * price) / leverage
  const fee = size * price * PAPER.feeRate
  if (margin + fee > state.cash) return { refused: 'Not enough free margin for that size' }
  state.cash -= margin + fee
  const held = state.positions.find((x) => x.coin === coin && x.side === side)
  if (held) {
    held.entry = (held.entry * held.size + price * size) / (held.size + size)
    held.size = round(held.size + size, decimalsOf(coin))
    held.margin += margin
  } else state.positions.push({ coin, side, size, entry: price, margin, stop: null, target: null })
  return {
    fill: {
      id: nextId(state),
      coin,
      side: side === 'long' ? 'buy' : 'sell',
      size,
      price,
      effect: held ? 'added' : 'opened',
      positionSide: side,
      feeUsd: fee,
    },
  }
}

/** Set (or replace) a protective stop or target on the whole position. */
export function paperTrigger(
  state: PaperState,
  coin: string,
  side: 'long' | 'short',
  kind: 'stop' | 'target',
  price: number | null,
): PaperTrigger | null | undefined {
  const p = state.positions.find((x) => x.coin === coin && x.side === side)
  if (!p) return undefined
  p[kind] = price === null ? null : { id: nextId(state), price }
  return p[kind]
}

/** Add (or, negative, remove) isolated margin. False when there isn't the cash, or it would leave too little. */
export function paperMargin(
  state: PaperState,
  coin: string,
  side: 'long' | 'short',
  deltaUsd: number,
): boolean {
  const p = state.positions.find((x) => x.coin === coin && x.side === side)
  if (!p) return false
  if (deltaUsd > state.cash) return false
  // Never below what 20× would need (Hyperliquid keeps its own floor; this one is the sandbox's).
  if (p.margin + deltaUsd < (p.entry * p.size) / 20) return false
  p.margin += deltaUsd
  state.cash -= deltaUsd
  return true
}

/** What a price tick did: stops and targets that fired, positions liquidated. */
export interface PaperEvent {
  kind: 'stop' | 'target' | 'liquidation'
  trigger: PaperTrigger | null
  fill: PaperFill
}

/**
 * Check every position against its mark: a stop or target that the price
 * crossed closes the position at its trigger; a liquidation price crossed
 * closes it there and the margin is lost. Mutates `state`.
 */
export function paperTick(state: PaperState, marks: Record<string, number>): PaperEvent[] {
  const events: PaperEvent[] = []
  for (const p of [...state.positions]) {
    const mark = marks[p.coin]
    if (mark === undefined) continue
    const long = p.side === 'long'
    const liq = paperLiquidation(p)
    if (long ? mark <= liq : mark >= liq) {
      // Liquidated at its price (the backstop takes what maintenance margin is
      // left, as Hyperliquid's liquidator vault does): the whole margin is lost.
      const margin = p.margin
      const fill = paperClose(state, p.coin, p.side, p.size, liq)
      if (fill) {
        state.cash -= margin + (fill.closedPnlUsd ?? 0)
        fill.closedPnlUsd = -margin
        events.push({ kind: 'liquidation', trigger: null, fill })
      }
      continue
    }
    const stop = p.stop
    if (stop && (long ? mark <= stop.price : mark >= stop.price)) {
      const fill = paperClose(state, p.coin, p.side, p.size, stop.price)
      if (fill) events.push({ kind: 'stop', trigger: stop, fill })
      continue
    }
    const target = p.target
    if (target && (long ? mark >= target.price : mark <= target.price)) {
      const fill = paperClose(state, p.coin, p.side, p.size, target.price)
      if (fill) events.push({ kind: 'target', trigger: target, fill })
    }
  }
  return events
}

/**
 * A guest's starting account, around live prices: BTC long 6× a drop away
 * from its liquidation alert (the rescue story), ETH short in profit with no
 * stop (lock it in), SOL long 3× (calm). The rest is free cash.
 */
export function seedPaper(mids: { BTC: number; ETH: number; SOL: number }): PaperState {
  const state: PaperState = { v: 1, cash: PAPER.startUsd, positions: [], offsets: {}, seq: 0 }
  const seed = (coin: string, side: 'long' | 'short', margin: number, leverage: number, entry: number) => {
    const size = round((margin * leverage) / entry, decimalsOf(coin))
    const held = (size * entry) / leverage
    state.cash -= held
    state.positions.push({ coin, side, size, entry, margin: held, stop: null, target: null })
  }
  // BTC: bought 3.9% above today's price at 6×: −22% on margin, about 13% from liquidation, so
  // the visitor's own "what if" (a 4% drop) is what crosses the 10% "Near liquidation" alert.
  seed('BTC', 'long', 1_000, 6, mids.BTC * 1.0388)
  // ETH: shorted 4% above today's price at 5×: +20% on margin, no stop.
  seed('ETH', 'short', 800, 5, mids.ETH * 1.04)
  // SOL: bought 2% below today's price at 3×.
  seed('SOL', 'long', 500, 3, mids.SOL * 0.98)
  return state
}

/** A stored state, checked: anything else (an old shape) starts over. */
export function readPaper(raw: unknown): PaperState | null {
  const s = raw as Partial<PaperState> | null
  if (s?.v !== 1 || !Array.isArray(s.positions) || typeof s.cash !== 'number') return null
  return { v: 1, cash: s.cash, positions: s.positions, offsets: s.offsets ?? {}, seq: s.seq ?? 0 }
}
