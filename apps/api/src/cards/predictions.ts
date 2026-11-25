import {
  type Card,
  type CardAction,
  DEFAULT_GLASSES_SETTINGS,
  GLYPH,
  PREDICTION,
  PRESETS,
  type Presets,
  VENUES,
} from '@soba/core'
import { formatCents } from '@soba/glass-format'
import type { PredictionAction, PredictionPosition } from '../venues/types'
import { formatQty, formatUsd, signedPct, signedUsd } from './numbers'

/**
 * Prediction-market holdings as glasses cards: the outcome and its odds first,
 * then what it is worth, then when it ends. Actions are presets only.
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

/** "ends in 5h", "ends Dec 10", or nothing when the venue gives no date. */
export function endsLabel(endsAt: number | null, now = Date.now()): string | null {
  if (endsAt === null) return null
  const left = endsAt - now
  if (left <= 0) return 'awaiting result'
  if (left < PREDICTION.endingSoonHours * HOUR) return `ends in ${Math.max(1, Math.round(left / HOUR))}h`
  return `ends ${new Date(endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}

/** What a trade on a bet is called, and its read-back (presets and spoken commands alike). */
export function predictionWords(
  p: PredictionPosition,
  action: PredictionAction,
): Pick<CardAction, 'label' | 'confirm'> {
  if (action.kind === 'sell') {
    const { percent } = action
    const shares = percent === 100 ? p.shares : p.shares * (percent / 100)
    return {
      label: percent === 100 ? 'Sell all' : percent === 50 ? 'Sell half' : `Sell ${percent}%`,
      confirm: [
        { text: `Sell ${formatQty(shares)} ${p.outcome} shares`, tone: 'bright' },
        {
          text: `~${formatCents(p.price)} each ${GLYPH.dot} about ${formatUsd(shares * p.price)}`,
          tone: 'normal',
        },
        { text: p.title, tone: 'dim' },
      ],
    }
  }
  const { usd } = action
  return {
    label: `Buy $${usd} more`,
    confirm: [
      { text: `Buy $${usd} more ${p.outcome}`, tone: 'bright' },
      {
        text: `~${formatCents(p.price)} each ${GLYPH.dot} about ${formatQty(usd / p.price)} shares`,
        tone: 'normal',
      },
      { text: p.title, tone: 'dim' },
    ],
  }
}

/** Trades only where they can work: a Live connection holding a trading key, on a market still trading. */
export function predictionTradable(p: PredictionPosition): boolean {
  // Test mode is read-only (Polymarket's test exchange needs approval), and a
  // won market is redeemed on Polymarket itself.
  return p.canTrade && p.mode === 'live' && !p.redeemable && p.price > 0
}

export function predictionActions(p: PredictionPosition, presets: Presets): CardAction[] {
  if (!predictionTradable(p)) return []
  const make = (action: PredictionAction): CardAction => ({
    id: encodePredictionAction(p.connectionId, action),
    ...predictionWords(p, action),
  })
  return [
    ...PRESETS.sellPercents.map((percent) => make({ kind: 'sell', tokenId: p.tokenId, percent })),
    make({ kind: 'buy', tokenId: p.tokenId, usd: presets.buyMoreUsd }),
  ]
}

export function predictionCard(
  p: PredictionPosition,
  now = Date.now(),
  presets: Presets = DEFAULT_GLASSES_SETTINGS.presets,
): Card {
  const ends = endsLabel(p.endsAt, now)
  const endingSoon = p.endsAt !== null && p.endsAt - now < PREDICTION.endingSoonHours * HOUR
  return {
    id: predictionCardId(p),
    kind: 'prediction',
    title: VENUES[p.venue].name,
    mode: p.mode,
    asOf: p.asOf,
    body: [
      { text: `${p.outcome} ${formatCents(p.price)}  ${signedPct(p.pnlPct * 100)}`, tone: 'bright' },
      { text: p.title, tone: 'normal' },
      {
        text: `${signedUsd(p.pnlUsd)} ${GLYPH.dot} ${formatQty(p.shares)} shares ${GLYPH.dot} ${formatUsd(p.valueUsd)}`,
        tone: 'normal',
      },
      p.redeemable
        ? { text: `Won ${GLYPH.dot} redeem on ${VENUES[p.venue].name}`, tone: 'bright' }
        : {
            text: [`avg ${formatCents(p.avgPrice)}`, ends].filter(Boolean).join(` ${GLYPH.dot} `),
            tone: endingSoon ? 'normal' : 'dim',
          },
    ],
    actions: predictionActions(p, presets),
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
