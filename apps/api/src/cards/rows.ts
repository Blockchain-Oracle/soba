import { type CardRow, GLYPH, PREDICTION, protectedBeforeLiquidation, RISK } from '@soba/core'
import { compactUsd, formatCents, formatUsdPrice } from '@soba/glass-format'
import type { Position, PredictionPosition } from '../venues/types'

/**
 * How each card reads as one row of the lens's Home table, in words (final
 * spec, "Home"), and where it ranks. Lower ranks come first: what can hurt
 * you now, then what's missing a safety net, then what's about to settle,
 * then the rest.
 *
 *   rank   0–20   liquidation inside the warning distance (closest first)
 *   rank  21      a won bet, money waiting
 *   rank  25–35   no stop
 *   rank  40–64   a bet ending within a day (soonest first)
 *   rank 100+     everything else, by liquidation distance
 *
 * Rows read "BTC long 6x · −$222 · stop $59,307", "ETH short 5x · 16% from
 * liquidation", "NEAR short 3x · −$54 · no stop", "No Fed rate cuts in 2026? · Yes 98¢".
 */

const HOUR = 60 * 60 * 1000

/** "-$38" · "+$5.91M" · "$0": the session's open P/L for Home's header. */
function signedCompact(value: number): string {
  if (Math.abs(value) < 0.5) return '$0'
  return `${value >= 0 ? '+' : '-'}${compactUsd(value)}`
}

/** The row's words, longest first, the first that fits the lens's 40 characters. */
const fitRow = (...options: string[]) =>
  options.find((t) => t.length <= ROW_CHARS) ?? options[options.length - 1]!

/** Room on a row after the pointer. */
const ROW_CHARS = 38

/**
 * A position as an App home row (`20-lens.md`, "Words"): "BTC long 6x · −$222 · stop $59,307",
 * "ETH short 5x · +$143 · no stop", "ETH short 5x · 16% from liquidation".
 */
export function positionRow(p: Position): CardRow {
  const name = `${p.symbol} ${p.side} ${Math.round(p.leverage)}x`
  const pnl = signedCompact(p.unrealizedPnlUsd)
  const liq = p.liquidationDistancePct
  // Lens 3.0's bar: the distance from liquidation, and whether a stop (or protection) stands before it.
  const gauge: Pick<CardRow, 'gauge'> =
    liq === null
      ? {}
      : { gauge: { kind: 'liq', pct: liq, stop: p.stopPrice !== null || protectedBeforeLiquidation(p) } }
  if (liq !== null && liq < RISK.warnLiqDistancePct && !protectedBeforeLiquidation(p)) {
    return {
      text: fitRow(
        `${name} ${GLYPH.dot} ${liqFrom(liq)} from liquidation`,
        `${name} ${GLYPH.dot} ${liqFrom(liq)} from liq`,
      ),
      needs: true,
      nearLiq: true,
      rank: Math.max(0, liq),
      ...gauge,
    }
  }
  if (p.stopPrice === null) {
    return {
      text: fitRow(`${name} ${GLYPH.dot} ${pnl} ${GLYPH.dot} no stop`, `${name} ${GLYPH.dot} no stop`),
      needs: true,
      rank: 25 + Math.min(liq ?? 100, 100) / 10,
      ...gauge,
    }
  }
  return {
    text: fitRow(
      `${name} ${GLYPH.dot} ${pnl} ${GLYPH.dot} stop $${formatUsdPrice(p.stopPrice)}`,
      `${name} ${GLYPH.dot} ${pnl}`,
    ),
    rank: 100 + (liq ?? 900),
    ...gauge,
  }
}

/** "16%" · "4.6%": whole numbers once it's not close. */
export function liqFrom(pct: number): string {
  return `${pct.toFixed(pct >= 10 ? 0 : 1)}%`
}

/**
 * A bet's question, short enough for a row, with the words that change its
 * meaning kept (no, not, by, after, the date): "Will no Fed rate cuts happen
 * in 2026?" → "No Fed rate cuts in 2026?". Longer ones end with a visible "…".
 */
export function shortQuestion(title: string, max = 26): string {
  let text = title
    .trim()
    .replace(/^will (there be )?/i, '')
    .replace(/\s+(happen|occur)\b/i, '')
  text = text.charAt(0).toUpperCase() + text.slice(1)
  if (text.length <= max) return text
  let out = ''
  for (const word of text.split(/\s+/)) {
    if (`${out} ${word}`.trim().length > max - 1) break
    out = `${out} ${word}`.trim()
  }
  return `${out || text.slice(0, max - 1)}…`
}

/** Room for a bet's question on its row: 40 characters, less the pointer, the dot and the price. */
const BET_ROW_CHARS = 40 - 2 - 3

export function predictionRow(p: PredictionPosition, now = Date.now()): CardRow {
  // Lens 3.0's meter: the held outcome's price and its move since entry.
  const gauge: Pick<CardRow, 'gauge'> = {
    gauge: {
      kind: 'odds',
      price: Math.max(0, Math.min(1, p.price)),
      move: p.price - p.avgPrice,
      outcome: p.outcome.slice(0, 16),
    },
  }
  if (p.redeemable) {
    return {
      text: `${shortQuestion(p.title, BET_ROW_CHARS - 3)} ${GLYPH.dot} won`,
      needs: true,
      rank: 21,
      ...gauge,
    }
  }
  const value = `${p.outcome} ${formatCents(p.price)}`
  const text = `${shortQuestion(p.title, BET_ROW_CHARS - value.length)} ${GLYPH.dot} ${value}`
  const left = p.endsAt === null ? null : p.endsAt - now
  if (left !== null && left > 0 && left < PREDICTION.endingSoonHours * HOUR) {
    const hours = Math.max(1, Math.round(left / HOUR))
    return { text, needs: hours <= 2, rank: 40 + hours, ...gauge }
  }
  return { text, rank: 500, ...gauge }
}
