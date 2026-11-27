import { protectedBeforeLiquidation, SHORTCUTS, type Shortcut, type ShortcutWhen } from '@soba/core'
import type { Fill, Position, PredictionPosition } from '../venues/types'

/**
 * When a shortcut fires. Pure, like alerts/rules.ts: the live engine passes in
 * what it sees and a memory it keeps; nothing here talks to a venue, the
 * database or the lens.
 *
 * A rule fires on a change of state, never on a level: when its condition
 * becomes true for a target (a position, a coin, a bet, an app), with a little
 * hysteresis so a price dancing on the line can't flood the lens. Repeating
 * rules also wait out their cooldown. After a restart the memory is empty, so
 * the rule's own last firing (from the database) stands in for it: a rule
 * still in its cooldown, or a once-only rule that already fired, stays quiet.
 */

export interface ShortcutMemory {
  /** Per rule and target: is the condition true now? */
  inside: Map<string, boolean>
  /** "Odds move X¢": the price when it last fired (or when first seen). */
  baseline: Map<string, number>
  /** When each rule and target was first seen (baselines settle during the warm-up). */
  seenAt: Map<string, number>
  /** When each rule last fired for each target. */
  firedAt: Map<string, number>
  /** Recent prices per coin, oldest first, for "moves X% in N minutes". */
  samples: Map<string, { at: number; price: number }[]>
}

export function newShortcutMemory(): ShortcutMemory {
  return { inside: new Map(), baseline: new Map(), seenAt: new Map(), firedAt: new Map(), samples: new Map() }
}

/** What fired, on what. */
export type ShortcutTarget =
  | { k: 'position'; position: Position }
  | { k: 'coin'; coin: string; price: number; change?: number; positions: Position[] }
  | { k: 'bet'; bet: PredictionPosition; change?: number }
  | { k: 'app'; connectionId: string; name: string; valueUsd: number }
  | { k: 'fill'; fill: Fill; positions: Position[] }

export interface ShortcutFire {
  shortcut: Shortcut
  /** Rule and target, for the cooldown and the history. */
  key: string
  target: ShortcutTarget
}

export interface ShortcutWorld {
  now: number
  positions: Position[]
  predictions: PredictionPosition[]
  /** A coin's price now (a position's mark, else the shared feed), or null. */
  price: (coin: string) => number | null
  /** A position's funding rate per hour (a fraction), or null when unknown. */
  fundingHourly: (p: Position) => number | null
  apps: { connectionId: string; name: string; valueUsd: number; freeUsd?: number | null }[]
}

const positionKey = (p: Position) => `${p.connectionId}:${p.instrument}:${p.side}`
const sameCoin = (a: string, b: string) => a.toUpperCase() === b.toUpperCase()

function inScope(p: Position, when: { coin?: string; side?: 'long' | 'short' }): boolean {
  return (!when.coin || sameCoin(p.symbol, when.coin)) && (!when.side || p.side === when.side)
}

/** Record a price for a coin (the engine calls this on every snapshot and quote, thinned to one per SHORTCUTS.sampleEveryMs). */
export function samplePrice(memory: ShortcutMemory, coin: string, price: number, now: number): void {
  const key = coin.toUpperCase()
  const list = memory.samples.get(key) ?? []
  const last = list[list.length - 1]
  if (last && now - last.at < SHORTCUTS.sampleEveryMs) {
    // Keep the latest price for "now", but don't grow the list faster than the sample rate.
    if (list.length > 1) list[list.length - 1] = { at: last.at, price }
    else list.push({ at: now, price })
  } else list.push({ at: now, price })
  const horizon = now - SHORTCUTS.maxWindowMin * 60_000 - SHORTCUTS.sampleEveryMs
  while (list.length > 2 && list[0]!.at < horizon) list.shift()
  memory.samples.set(key, list)
}

/**
 * Recent prices from the venue's own candles, placed before what the engine
 * has sampled itself: a move rule needs its whole window covered, and a new
 * engine (a restart, a new account) would otherwise be blind for up to
 * `maxWindowMin`. Only fills the time before the first sample; never replaces one.
 */
export function warmPrices(
  memory: ShortcutMemory,
  coin: string,
  history: { at: number; price: number }[],
): void {
  const key = coin.toUpperCase()
  const list = memory.samples.get(key) ?? []
  const first = list[0]?.at ?? Number.POSITIVE_INFINITY
  const before = history
    .filter((h) => h.at < first && h.price > 0 && Number.isFinite(h.price))
    .sort((a, b) => a.at - b.at)
  if (before.length) memory.samples.set(key, [...before, ...list])
}

/** The percent change over the last `minutes`, when the samples reach that far back. */
export function changeOver(
  memory: ShortcutMemory,
  coin: string,
  minutes: number,
  now: number,
): number | null {
  const list = memory.samples.get(coin.toUpperCase())
  if (!list || list.length < 2) return null
  const from = now - minutes * 60_000
  // The newest sample at or before the window's start; the window must be covered.
  let then: { at: number; price: number } | undefined
  for (const s of list) {
    if (s.at <= from + SHORTCUTS.sampleEveryMs) then = s
    else break
  }
  const latest = list[list.length - 1]!
  if (!then || then === latest || then.price <= 0) return null
  return ((latest.price - then.price) / then.price) * 100
}

/** A line with hysteresis: once true, it stays true until the value is back past the line by `rearm`. */
function crossed(
  op: 'above' | 'below',
  value: number,
  line: number,
  rearm: number,
  was: boolean | undefined,
): boolean {
  if (op === 'above') return was ? value > line - rearm : value >= line
  return was ? value < line + rearm : value <= line
}

const rearmOf = (line: number, floor: number) => Math.max(Math.abs(line) * SHORTCUTS.rearmShare, floor)

/**
 * Every armed shortcut against what the engine sees now. Returns what fired,
 * most urgent first (liquidation, then closes and stops, then notices).
 */
export function checkShortcuts(
  memory: ShortcutMemory,
  shortcuts: Shortcut[],
  world: ShortcutWorld,
): ShortcutFire[] {
  const { now } = world
  const fired: ShortcutFire[] = []
  const seen = new Set<string>()

  /** Record the state; fire when it just became true and has cooled down. */
  const edge = (s: Shortcut, key: string, inside: boolean, target: ShortcutTarget) => {
    seen.add(key)
    const was = memory.inside.get(key)
    memory.inside.set(key, inside)
    if (!inside || was) return
    if (was === undefined && s.firedAt !== null) {
      // First look since a restart (or since this target appeared), already true, and it fired
      // before: the saved firing is the cooldown's memory.
      if (now - s.firedAt < s.cooldownMin * 60_000 || !s.repeat) return
    }
    const last = memory.firedAt.get(key)
    if (last !== undefined && now - last < s.cooldownMin * 60_000) return
    memory.firedAt.set(key, now)
    fired.push({ shortcut: s, key, target })
  }

  for (const s of shortcuts) {
    if (!s.on) continue
    const when = s.when
    const base = `${s.id}|`
    switch (when.k) {
      case 'liq':
        for (const p of world.positions) {
          if (!inScope(p, when) || p.liquidationDistancePct === null) continue
          const key = base + positionKey(p)
          const was = memory.inside.get(key)
          const d = p.liquidationDistancePct
          const protectedDefault =
            s.source === 'starter' && s.do.k === 'notify' && protectedBeforeLiquidation(p, now)
          edge(s, key, !protectedDefault && (was ? d < when.below + SHORTCUTS.liqRearmPct : d < when.below), {
            k: 'position',
            position: p,
          })
        }
        break
      case 'roi':
        for (const p of world.positions) {
          if (!inScope(p, when)) continue
          const key = base + positionKey(p)
          const v = p.returnOnMargin * 100
          edge(s, key, crossed(when.op, v, when.pct, rearmOf(when.pct, 1), memory.inside.get(key)), {
            k: 'position',
            position: p,
          })
        }
        break
      case 'pnl':
        for (const p of world.positions) {
          if (!inScope(p, when)) continue
          const key = base + positionKey(p)
          edge(
            s,
            key,
            crossed(when.op, p.unrealizedPnlUsd, when.usd, rearmOf(when.usd, 1), memory.inside.get(key)),
            {
              k: 'position',
              position: p,
            },
          )
        }
        break
      case 'funding':
        for (const p of world.positions) {
          if (!inScope(p, when)) continue
          const hourly = world.fundingHourly(p)
          if (hourly === null) continue
          // Longs pay when funding is positive, shorts when it's negative.
          const paidApr = (p.side === 'long' ? hourly : -hourly) * 24 * 365 * 100
          const key = base + positionKey(p)
          edge(
            s,
            key,
            crossed('above', paidApr, when.aprPct, rearmOf(when.aprPct, 1), memory.inside.get(key)),
            {
              k: 'position',
              position: p,
            },
          )
        }
        break
      case 'price': {
        const price = world.price(when.coin)
        if (price === null) break
        const key = base + when.coin.toUpperCase()
        const positions = world.positions.filter((p) => sameCoin(p.symbol, when.coin))
        edge(s, key, crossed(when.op, price, when.value, when.value * 0.002, memory.inside.get(key)), {
          k: 'coin',
          coin: when.coin.toUpperCase(),
          price,
          positions,
        })
        break
      }
      case 'move': {
        const coins = when.coin
          ? [when.coin.toUpperCase()]
          : [...new Set(world.positions.map((p) => p.symbol.toUpperCase()))]
        for (const coin of coins) {
          const change = changeOver(memory, coin, when.minutes, now)
          const price = world.price(coin)
          if (change === null || price === null) continue
          const key = `${base}${coin}`
          const was = memory.inside.get(key)
          const line = was ? when.pct * (1 - SHORTCUTS.rearmShare) : when.pct
          const inside =
            when.dir === 'up'
              ? change >= line
              : when.dir === 'down'
                ? change <= -line
                : Math.abs(change) >= line
          edge(s, key, inside, {
            k: 'coin',
            coin,
            price,
            change,
            positions: world.positions.filter((p) => sameCoin(p.symbol, coin)),
          })
        }
        break
      }
      case 'odds':
        for (const bet of world.predictions) {
          if (when.tokenId && bet.tokenId !== when.tokenId) continue
          const key = `${base}${bet.connectionId}:${bet.tokenId}`
          if (when.op === 'moves') {
            seen.add(key)
            const started = memory.seenAt.get(key)
            if (started === undefined) memory.seenAt.set(key, now)
            const baseline = memory.baseline.get(key)
            if (baseline === undefined || now - (started ?? now) < SHORTCUTS.warmupMs) {
              memory.baseline.set(key, bet.price)
              continue
            }
            const change = bet.price - baseline
            const last = memory.firedAt.get(key)
            if (
              Math.abs(change) * 100 >= when.cents &&
              (last === undefined || now - last >= s.cooldownMin * 60_000)
            ) {
              memory.baseline.set(key, bet.price)
              memory.firedAt.set(key, now)
              fired.push({ shortcut: s, key, target: { k: 'bet', bet, change } })
            }
          } else {
            const cents = bet.price * 100
            edge(s, key, crossed(when.op, cents, when.cents, 1, memory.inside.get(key)), { k: 'bet', bet })
          }
        }
        break
      case 'balance':
        for (const app of world.apps) {
          if (when.connectionId && app.connectionId !== when.connectionId) continue
          // Free money where it trades, or the app's total.
          const value = when.of === 'free' ? app.freeUsd : app.valueUsd
          if (value === null || value === undefined) continue
          const key = `${base}${app.connectionId}`
          edge(s, key, crossed(when.op, value, when.usd, rearmOf(when.usd, 1), memory.inside.get(key)), {
            k: 'app',
            ...app,
          })
        }
        break
      case 'filled':
      case 'phrase':
        // Events, not states: see checkFill and the voice session.
        break
    }
  }

  // Targets that went away (a closed position, a sold bet) start fresh if they come back.
  for (const map of [memory.inside, memory.baseline, memory.seenAt]) {
    for (const key of map.keys()) if (!seen.has(key)) map.delete(key)
  }
  return fired.sort((a, b) => urgency(a.shortcut.when, a.shortcut) - urgency(b.shortcut.when, b.shortcut))
}

/** An order filled: the "order filled" shortcuts that match its coin. */
export function checkFill(
  memory: ShortcutMemory,
  shortcuts: Shortcut[],
  fill: Fill,
  positions: Position[],
  now: number,
): ShortcutFire[] {
  if (fill.outcome) return [] // bets have their own odds rules
  return shortcuts.flatMap((s): ShortcutFire[] => {
    if (!s.on || s.when.k !== 'filled') return []
    if (s.when.coin && !sameCoin(fill.market, s.when.coin)) return []
    // One proposal per coin per cooldown, however many partial fills arrive.
    const key = `${s.id}|${fill.connectionId}:${fill.market.toUpperCase()}`
    const last = memory.firedAt.get(key)
    if (last !== undefined && now - last < s.cooldownMin * 60_000) return []
    memory.firedAt.set(key, now)
    const held = positions.filter(
      (p) => p.connectionId === fill.connectionId && sameCoin(p.symbol, fill.market),
    )
    return [{ shortcut: s, key, target: { k: 'fill', fill, positions: held } }]
  })
}

/** Most urgent first: liquidation, then anything that reduces risk, then the rest, then notices. */
function urgency(when: ShortcutWhen, s: Shortcut): number {
  if (when.k === 'liq') return 0
  if (
    s.do.k === 'close' ||
    s.do.k === 'stop' ||
    s.do.k === 'stopToEntry' ||
    s.do.k === 'margin' ||
    s.do.k === 'cancel'
  )
    return 1
  if (s.do.k === 'notify') return 3
  return 2
}
