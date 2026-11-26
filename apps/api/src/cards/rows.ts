import { type CardRow, GLYPH, PREDICTION, protectedBeforeLiquidation, RISK } from '@soba/core'
import { compactUsd, formatCents } from '@soba/glass-format'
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
 * Rows read "BTC short · +2.5% on margin", "ETH short · liq 4% away",
 * "NEAR short · no stop · -54% on margin", "No Fed rate cuts in 2026? · Yes 98¢".
 */

const HOUR = 60 * 60 * 1000

/** A return in the row: one decimal under 10%, whole numbers above (the row stays inside 40 characters). */
function rowPct(value: number): string {
  const abs = Math.abs(value)
  return `${value >= 0 ? '+' : '-'}${abs.toFixed(abs >= 10 ? 0 : 1)}%`
}

/** "-$38" · "+$5.91M" · "$0": the session's open P/L for Home's header. */
export function signedCompact(value: number): string {
  if (Math.abs(value) < 0.5) return '$0'
  return `${value >= 0 ? '+' : '-'}${compactUsd(value)}`
}

/** "4% away" · "4.6% away": whole numbers once it's not close. */
export function liqAway(pct: number): string {
  return `${pct.toFixed(pct >= 10 ? 0 : 1)}% away`
}

export function positionRow(p: Position): CardRow {
  const name = `${p.symbol} ${p.side}`
  const ret = `${rowPct(p.returnOnMargin * 100)} on margin`
  const liq = p.liquidationDistancePct
  if (liq !== null && liq < RISK.warnLiqDistancePct && !protectedBeforeLiquidation(p)) {
    return {
      text: `${name} ${GLYPH.dot} liq ${liqAway(liq)}`,
      needs: true,
      nearLiq: true,
      rank: Math.max(0, liq),
    }
  }
  if (p.stopPrice === null) {
    return {
      text: `${name} ${GLYPH.dot} no stop ${GLYPH.dot} ${ret}`,
      needs: true,
      rank: 25 + Math.min(liq ?? 100, 100) / 10,
    }
  }
  return { text: `${name} ${GLYPH.dot} ${ret}`, rank: 100 + (liq ?? 900) }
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
  if (p.redeemable) {
    return { text: `${shortQuestion(p.title, BET_ROW_CHARS - 3)} ${GLYPH.dot} won`, needs: true, rank: 21 }
  }
  const value = `${p.outcome} ${formatCents(p.price)}`
  const text = `${shortQuestion(p.title, BET_ROW_CHARS - value.length)} ${GLYPH.dot} ${value}`
  const left = p.endsAt === null ? null : p.endsAt - now
  if (left !== null && left > 0 && left < PREDICTION.endingSoonHours * HOUR) {
    const hours = Math.max(1, Math.round(left / HOUR))
    return { text, needs: hours <= 2, rank: 40 + hours }
  }
  return { text, rank: 500 }
}
