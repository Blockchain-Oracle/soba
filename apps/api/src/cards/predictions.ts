import {
  type Card,
  type CardAction,
  type CardLine,
  DEFAULT_GLASSES_SETTINGS,
  GLYPH,
  PREDICTION,
  PRESETS,
  type Presets,
  VENUES,
} from '@soba/core'
import { charWrap, formatCents } from '@soba/glass-format'
import { betTerms, concreteBet, sealTerms } from '../trade/terms'
import type { PredictionAction, PredictionPosition } from '../venues/types'
import { formatQty, formatUsd, signedUsd } from './numbers'
import { predictionRow } from './rows'

/**
 * Prediction-market holdings as lens cards (final spec, "Detail" and
 * "Read-back"): the full question always, wrapped, never cut; then the
 * outcome, its price and the holding's return. A question too long for two
 * lines is read-only on the lens (the website shows it whole).
 */

const HOUR = 60 * 60 * 1000

export function predictionCardId(p: PredictionPosition): string {
  return `pred:${p.connectionId}:${p.tokenId}`
}

/** Opaque to the plugin; the server re-validates against live state. Four parts, unlike perps (five). */
export function encodePredictionAction(connectionId: string, action: PredictionAction): string {
  const value = action.kind === 'sell' ? action.percent : action.usd
  return `${connectionId}|p${action.kind}|${action.tokenId}|${value}`
}

/** Only preset values decode; anything else (tampered, stale) is refused. */
export function decodePredictionAction(
  id: string,
  presets: Presets = DEFAULT_GLASSES_SETTINGS.presets,
): { connectionId: string; action: PredictionAction } | null {
  const parts = id.split('|')
  if (parts.length !== 4) return null
  const [connectionId, kind, tokenId, raw] = parts as [string, string, string, string]
  const value = Number(raw)
  if (!connectionId || !/^\d+$/.test(tokenId) || !Number.isFinite(value)) return null
  if (kind === 'psell') {
    return (PRESETS.sellPercents as readonly number[]).includes(value)
      ? { connectionId, action: { kind: 'sell', tokenId, percent: value } }
      : null
  }
  if (kind === 'pbuy') {
    return value === presets.buyMoreUsd
      ? { connectionId, action: { kind: 'buy', tokenId, usd: value } }
      : null
  }
  return null
}

/** "ends in 5h", "ends 10 Dec", or nothing when the venue gives no date. */
export function endsLabel(endsAt: number | null, now = Date.now()): string | null {
  if (endsAt === null) return null
  const left = endsAt - now
  if (left <= 0) return 'awaiting result'
  if (left < PREDICTION.endingSoonHours * HOUR) return `ends in ${Math.max(1, Math.round(left / HOUR))}h`
  return `ends ${new Date(endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}

/** The question in lens lines (40 characters each), whole. */
export function questionLines(title: string): string[] {
  return charWrap(title.trim())
}

/** A line that goes on past the lens: cut between words, with "..." that still fits 40. */
export function cutLine(text: string): string {
  let out = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (`${out} ${word}`.trim().length > LINE_CHARS - 3) break
    out = `${out} ${word}`.trim()
  }
  return `${out || text.slice(0, LINE_CHARS - 3)}...`
}

/** Characters on a lens line. */
const LINE_CHARS = 40

/** "+21.9%": the holding's return, not a cents move. */
function holdingPct(value: number): string {
  const abs = Math.abs(value)
  return `${value >= 0 ? '+' : '-'}${abs.toFixed(abs >= 100 ? 0 : 1)}%`
}

/**
 * What a trade on a bet is called, its read-back and the Sending line
 * (presets, spoken commands and shortcuts alike). The question is always
 * there in full; the venue is the last line.
 */
export function predictionWords(
  p: PredictionPosition,
  action: PredictionAction,
  /** "Polymarket", or "Polymarket · …4f2a" when there are two accounts there. */
  account?: string,
): Pick<CardAction, 'label' | 'confirm' | 'verb' | 'summary'> {
  const q = questionLines(p.title)
  const venue = account ?? VENUES[p.venue].name
  const head: CardLine[] = q.slice(0, 2).map((text) => ({ text, tone: 'bright' }))
  if (action.kind === 'sell') {
    const { percent } = action
    // Exactly the shares that are sent (Polymarket takes two decimals).
    const exact = concreteBet(p, action)
    const shares = exact.kind === 'sell' ? (exact.shares ?? 0) : 0
    const part = percent === 100 ? 'all' : `${percent}%`
    // Exactly the shares sent (two decimals, as Polymarket takes them).
    const amount = `${shares.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${p.outcome}`
    return {
      label: percent === 100 ? 'Sell all' : `Sell ${percent}%`,
      summary: `Sell ${part} ${GLYPH.dot} ${amount}`,
      verb: 'send',
      confirm:
        q.length === 1
          ? [
              ...head,
              { text: `Sell ${part}: ${amount} shares`, tone: 'normal' },
              {
                text: `About ${formatCents(p.price)} each ${GLYPH.dot} ~${formatUsd(shares * p.price)}`,
                tone: 'normal',
              },
              { text: venue, tone: 'dim' },
            ]
          : [
              ...head,
              {
                text: `Sell ${part}: ${amount} ${GLYPH.dot} ~${formatUsd(shares * p.price)}`,
                tone: 'normal',
              },
              { text: venue, tone: 'dim' },
            ],
    }
  }
  const { usd } = action
  const shares = `~${formatQty(usd / p.price)} shares`
  return {
    label: `Buy $${usd} more`,
    summary: `Buy $${usd} ${p.outcome} ${GLYPH.dot} ${shares}`,
    verb: 'send',
    confirm:
      q.length === 1
        ? [
            ...head,
            { text: `Buy $${usd} more ${p.outcome}`, tone: 'normal' },
            { text: `About ${formatCents(p.price)} each ${GLYPH.dot} ${shares}`, tone: 'normal' },
            { text: venue, tone: 'dim' },
          ]
        : [
            ...head,
            {
              text: `Buy $${usd} ${p.outcome} ${GLYPH.dot} ${shares} at ${formatCents(p.price)}`,
              tone: 'normal',
            },
            { text: venue, tone: 'dim' },
          ],
  }
}

/**
 * Trades only where they can work: a Live connection holding a trading key,
 * on a market still trading, with a question short enough to read back whole.
 */
export function predictionTradable(p: PredictionPosition): boolean {
  // Test mode is read-only (Polymarket's test exchange needs approval), and a
  // won market is redeemed on Polymarket itself.
  return p.canTrade && p.mode === 'live' && !p.redeemable && p.price > 0 && questionLines(p.title).length <= 2
}

function predictionActions(p: PredictionPosition, presets: Presets, account?: string): CardAction[] {
  if (!predictionTradable(p)) return []
  const make = (action: PredictionAction): CardAction => {
    const id = encodePredictionAction(p.connectionId, action)
    return { id, ...predictionWords(p, action, account), terms: sealTerms(id, betTerms(p, action)) }
  }
  return [
    ...PRESETS.sellPercents.map((percent) => make({ kind: 'sell', tokenId: p.tokenId, percent })),
    make({ kind: 'buy', tokenId: p.tokenId, usd: presets.buyMoreUsd }),
  ]
}

/**
 * A bet's chart fits under its Detail only when nothing required is below it:
 * a one-line question on a bet that can trade (a read-only or won bet keeps
 * its explanation in words).
 */
export function betChartFits(p: PredictionPosition): boolean {
  return questionLines(p.title).length === 1 && predictionTradable(p)
}

/**
 * A bet's Detail (final spec, "Detail"): the whole question first, wrapped,
 * never cut while it fits two lines; the outcome, price and return; and, when
 * it can't trade, why, always in words. A longer question is cut visibly
 * ("...") so the outcome, its price and the reason always stay on the lens.
 */
export function predictionCard(
  p: PredictionPosition,
  now = Date.now(),
  presets: Presets = DEFAULT_GLASSES_SETTINGS.presets,
  account?: string,
  /** Why this account can't bet now (the graph's reason), when it can't. */
  blocked?: string,
): Card {
  const q = questionLines(p.title)
  const where = account ?? VENUES[p.venue].name
  const ends = endsLabel(p.endsAt, now)
  const actions = predictionActions(p, presets, where)
  const price = `${p.outcome} ${formatCents(p.price)} ${GLYPH.dot} P/L ${holdingPct(p.pnlPct * 100)}`
  const holding = [`${formatQty(p.shares)} shares`, ends].filter(Boolean).join(` ${GLYPH.dot} `)
  // Tradable but too long to read back whole: the website trades it, and says why.
  const tooLong = actions.length === 0 && predictionTradable({ ...p, title: q.slice(0, 2).join(' ') })
  const why = p.redeemable
    ? `Won ${GLYPH.dot} claim it on the website`
    : tooLong
      ? 'Long question: trade on the website'
      : actions.length === 0
        ? (blocked ?? 'Trading is off for this account')
        : null
  // Past two lines the question is cut, visibly, so the outcome, its price and why always show.
  const cut = q.length > 2 ? cutLine(q[1] ?? '') : (q[1] ?? '')
  const lines: string[] =
    q.length === 1
      ? [q[0] ?? '', price, holding, why ?? `${signedUsd(p.pnlUsd)} ${GLYPH.dot} ${where}`]
      : [q[0] ?? '', cut, price, why ?? holding]
  return {
    id: predictionCardId(p),
    kind: 'prediction',
    title: 'Bet',
    subject: 'Bet',
    target: 'bet',
    account: where,
    mode: p.mode,
    asOf: p.asOf,
    body: lines.map((text, i) => ({ text, tone: i === 0 || text === price ? 'bright' : 'normal' })),
    actions,
    row: predictionRow(p, now),
    // Lens 3.0: the app's mark, and Detail's numbers under the bet's chart.
    venue: p.venue,
    facts: [
      ['Price', `${p.outcome} ${formatCents(p.price)}`.slice(0, 20)],
      ['Bought at', formatCents(p.avgPrice)],
      ['Shares', formatQty(p.shares).slice(0, 20)],
      ['P/L', signedUsd(p.pnlUsd).slice(0, 20)],
    ],
  }
}

/** Won holdings first (money waiting), then markets ending soonest, then the largest. */
export function byPredictionUrgency(a: PredictionPosition, b: PredictionPosition): number {
  if (a.redeemable !== b.redeemable) return a.redeemable ? -1 : 1
  const ea = a.endsAt ?? Number.POSITIVE_INFINITY
  const eb = b.endsAt ?? Number.POSITIVE_INFINITY
  const soonA = ea - Date.now() < PREDICTION.endingSoonHours * HOUR
  const soonB = eb - Date.now() < PREDICTION.endingSoonHours * HOUR
  if (soonA !== soonB) return soonA ? -1 : 1
  if (soonA && soonB && ea !== eb) return ea - eb
  return b.valueUsd - a.valueUsd
}
