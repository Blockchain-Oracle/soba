import { ALERTS, type AlertSettings, type PriceAlert, protectedBeforeLiquidation } from '@soba/core'
import type { Position, PredictionPosition } from '../venues/types'

/**
 * When an alert fires. Pure: the live engine passes in what it sees and a
 * memory it keeps; nothing here talks to a venue, the database or the lens.
 *
 * Every rule fires on a change of state, never on a level: crossing into the
 * liquidation line (and out again by a margin before it can fire again), or
 * moving a set amount from where the last alert left it. Each alert also has a
 * cooldown, so a price dancing on a line can't flood the lens.
 */

export interface AlertMemory {
  /** Liquidation: is this position inside the line now? */
  inside: Map<string, boolean>
  /** Big move and odds move: the value when the last alert fired (or when first seen). */
  baseline: Map<string, number>
  /** When each position or bet was first seen (its baseline settles during the warm-up). */
  seenAt: Map<string, number>
  /** When each alert last fired, for the cooldown. */
  firedAt: Map<string, number>
}

export function newMemory(): AlertMemory {
  return { inside: new Map(), baseline: new Map(), seenAt: new Map(), firedAt: new Map() }
}

/** Still settling: the baseline follows the value instead of alerting on it. */
function warming(memory: AlertMemory, key: string, now: number): boolean {
  const seen = memory.seenAt.get(key)
  if (seen === undefined) memory.seenAt.set(key, now)
  return now - (seen ?? now) < ALERTS.warmupMs
}

export type Trigger =
  | { kind: 'liquidation'; key: string; position: Position; distancePct: number }
  /** `change`: return on margin, in percentage points, since the baseline. */
  | { kind: 'move'; key: string; position: Position; change: number }
  /** `change`: the outcome's price (0–1 scale) since the baseline. */
  | { kind: 'odds'; key: string; prediction: PredictionPosition; change: number }
  | { kind: 'price'; key: string; itemId: string; alert: PriceAlert; price: number }

/** Most urgent first: when several fire at once, the lens shows the first. */
const URGENCY: Record<Trigger['kind'], number> = { liquidation: 0, price: 1, odds: 2, move: 3 }

const positionKey = (p: Position) => `${p.connectionId}:${p.instrument}:${p.side}`

function cooled(memory: AlertMemory, key: string, now: number): boolean {
  const last = memory.firedAt.get(key)
  return last === undefined || now - last >= ALERTS.cooldownMs
}

/** Positions and bets: near liquidation, big moves, odds moves. */
export function checkPositions(
  memory: AlertMemory,
  positions: Position[],
  predictions: PredictionPosition[],
  settings: AlertSettings,
  now: number,
): Trigger[] {
  const fired: Trigger[] = []
  const seen = new Set<string>()
  const fire = (trigger: Trigger) => {
    memory.firedAt.set(trigger.key, now)
    fired.push(trigger)
  }

  for (const p of positions) {
    const liqKey = `liq:${positionKey(p)}`
    const moveKey = `move:${positionKey(p)}`
    seen.add(liqKey).add(moveKey)

    const distance = p.liquidationDistancePct
    if (settings.liquidation.on && distance !== null) {
      const was = memory.inside.get(liqKey)
      const line = settings.liquidation.withinPct
      // Hysteresis: once inside, it must clear the line by a margin to count as out.
      const inside =
        !protectedBeforeLiquidation(p, now) && (was ? distance < line + ALERTS.liqRearmPct : distance < line)
      memory.inside.set(liqKey, inside)
      if (inside && !was && cooled(memory, liqKey, now)) {
        fire({ kind: 'liquidation', key: liqKey, position: p, distancePct: distance })
      }
    } else {
      memory.inside.delete(liqKey)
    }

    const roe = p.returnOnMargin * 100
    const base = memory.baseline.get(moveKey)
    if (warming(memory, moveKey, now) || base === undefined || !settings.move.on) {
      // Turning the rule on later starts from here, not from the whole session's move.
      memory.baseline.set(moveKey, roe)
    } else if (Math.abs(roe - base) >= settings.move.pct && cooled(memory, moveKey, now)) {
      memory.baseline.set(moveKey, roe)
      fire({ kind: 'move', key: moveKey, position: p, change: roe - base })
    }
  }

  for (const bet of predictions) {
    const key = `odds:${bet.connectionId}:${bet.tokenId}`
    seen.add(key)
    const base = memory.baseline.get(key)
    if (warming(memory, key, now) || base === undefined || !settings.odds.on) {
      memory.baseline.set(key, bet.price)
    } else if (Math.abs(bet.price - base) * 100 >= settings.odds.points && cooled(memory, key, now)) {
      memory.baseline.set(key, bet.price)
      fire({ kind: 'odds', key, prediction: bet, change: bet.price - base })
    }
  }

  // Closed positions and sold bets start fresh if they come back (the cooldown still applies).
  for (const map of [memory.inside, memory.baseline, memory.seenAt]) {
    for (const key of map.keys()) if (!seen.has(key)) map.delete(key)
  }
  return fired.sort((a, b) => URGENCY[a.kind] - URGENCY[b.kind])
}

/** One-time price alerts on watched items: fires each armed alert whose line the price reached. */
export function checkPriceAlerts(
  checks: { itemId: string; alert: PriceAlert; price: number | null }[],
): Trigger[] {
  return checks.flatMap(({ itemId, alert, price }) => {
    if (alert.firedAt !== null || price === null) return []
    const hit = alert.direction === 'above' ? price >= alert.value : price <= alert.value
    return hit ? [{ kind: 'price' as const, key: `price:${alert.id}`, itemId, alert, price }] : []
  })
}

/** A new alert's direction: the side of today's price its line is on. */
export function directionFor(value: number, price: number): 'above' | 'below' {
  return value >= price ? 'above' : 'below'
}
