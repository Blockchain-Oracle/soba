import { z } from 'zod'
import type { Mode } from './card'
import { TRADE, TradeLimitsSchema } from './trade'
import { PRESETS, RISK, type VenueId } from './venues'
import { VoiceSettingsSchema } from './voice'

/**
 * Alerts, the watchlist and the per-user glasses settings (action sizes).
 * The website edits them, the server enforces them, the glasses show them.
 */

export const ALERTS = {
  /** "Mute alerts" lasts this long (glasses menu, phone page, website). */
  muteMs: 15 * 60_000,
  /** The same alert (one position, one rule) fires at most this often, even if it flaps. */
  cooldownMs: 10 * 60_000,
  /** A position must move this many points back out before its liquidation alert re-arms. */
  liqRearmPct: 3,
  /**
   * Big-move and odds alerts measure from a baseline taken this long after
   * Sōba starts reading a position: the first REST price and the first live
   * price can differ, and that gap isn't a move.
   */
  warmupMs: 30_000,
  /** Choices offered on the website. Liquidation: how close (percent of mark price). */
  liqChoices: [5, 10, 15, 20, 30],
  /** Big move: change in return on margin, in percentage points, since the last alert. */
  moveChoices: [10, 25, 50, 100],
  /** Bet odds: change in an outcome's price, in cents, since the last alert. */
  oddsChoices: [5, 10, 20],
  /** Watchlist size: it has to fit a few glasses cards. */
  maxWatchItems: 12,
  /** Price alerts per watched item. */
  maxRulesPerItem: 3,
  /** Coins per line on the watchlist card, and lines per card. */
  coinsPerLine: 2,
  linesPerCard: 4,
} as const

/** Choices for the action sizes the glasses offer (no typing on the lens). */
export const PRESET_CHOICES = {
  closePercents: [10, 25, 33, 50, 75, 100],
  /** At most this many close sizes on a card. */
  maxClose: 3,
  marginStepUsd: [10, 25, 50, 100, 250],
  stopDistancePct: [1, 2, 3, 5, 10],
  targetDistancePct: [2, 4, 5, 10, 20],
  buyMoreUsd: [5, 10, 25, 50, 100],
  /** Opening from a coin card on the glasses (the read-back swipes between these). */
  openMarginUsd: [10, 25, 50, 100, 250],
  /** Swapping or moving money between spot and perps from the glasses. */
  swapUsd: [10, 25, 50, 100, 250],
  openLeverage: [1, 2, 3, 5, 10, 20],
  /** Changing a position's leverage from its card. */
  leverageSteps: [2, 3, 5, 10, 20],
  /** Copying a Telegram call: the margin put in, and the most leverage used (the call's, capped). */
  copyMarginUsd: [10, 25, 50, 100, 250],
  copyMaxLeverage: [1, 2, 3, 5, 10, 20],
} as const

const oneOf = (choices: readonly number[]) =>
  z.number().refine((v) => choices.includes(v), { message: `Pick one of ${choices.join(', ')}` })

export const AlertSettingsSchema = z.object({
  /** A position gets this close to liquidation. */
  liquidation: z.object({ on: z.boolean(), withinPct: oneOf(ALERTS.liqChoices) }),
  /** A position's return on margin moves this much. */
  move: z.object({ on: z.boolean(), pct: oneOf(ALERTS.moveChoices) }),
  /** A bet's odds move this many cents. */
  odds: z.object({ on: z.boolean(), points: oneOf(ALERTS.oddsChoices) }),
  /** A trade filled at a venue (from anywhere but Sōba, whose receipts show already). */
  fills: z.object({ on: z.boolean() }),
  /** A trading call arrived from Telegram (it also waits on the deck). */
  calls: z.object({ on: z.boolean() }),
  /** Money moved in or out of a connected Live Trust Wallet (Nansen alerts). */
  walletMoves: z.object({ on: z.boolean() }),
})
export type AlertSettings = z.infer<typeof AlertSettingsSchema>

export const PresetsSchema = z.object({
  closePercents: z
    .array(oneOf(PRESET_CHOICES.closePercents))
    .min(1, 'Keep at least one close size')
    .max(PRESET_CHOICES.maxClose, `At most ${PRESET_CHOICES.maxClose} close sizes`)
    .transform((list) => [...new Set(list)].sort((a, b) => a - b)),
  marginStepUsd: oneOf(PRESET_CHOICES.marginStepUsd),
  stopDistancePct: oneOf(PRESET_CHOICES.stopDistancePct),
  targetDistancePct: oneOf(PRESET_CHOICES.targetDistancePct),
  buyMoreUsd: oneOf(PRESET_CHOICES.buyMoreUsd),
  openMarginUsd: oneOf(PRESET_CHOICES.openMarginUsd),
  swapUsd: oneOf(PRESET_CHOICES.swapUsd),
  openLeverage: oneOf(PRESET_CHOICES.openLeverage),
  copyMarginUsd: oneOf(PRESET_CHOICES.copyMarginUsd),
  copyMaxLeverage: oneOf(PRESET_CHOICES.copyMaxLeverage),
})
export type Presets = z.infer<typeof PresetsSchema>

/** Gesture hints on the lens: auto (full for the first sessions, then short), always full, or short. */
export const TipsSchema = z.enum(['auto', 'full', 'short'])
export type Tips = z.infer<typeof TipsSchema>

export const LensSettingsSchema = z.object({ tips: TipsSchema })
export type LensSettings = z.infer<typeof LensSettingsSchema>

export const GlassesSettingsSchema = z.object({
  alerts: AlertSettingsSchema,
  presets: PresetsSchema,
  voice: VoiceSettingsSchema,
  /** The most one order may put at risk, on any surface. */
  trading: TradeLimitsSchema.default({ maxOrderUsd: TRADE.defaultMaxOrderUsd }),
  /** How the lens talks to the wearer (Lens 2.0). */
  lens: LensSettingsSchema.default({ tips: 'auto' }),
})
export type GlassesSettings = z.infer<typeof GlassesSettingsSchema>

export const DEFAULT_GLASSES_SETTINGS: GlassesSettings = {
  alerts: {
    liquidation: { on: true, withinPct: RISK.urgentLiqDistancePct },
    move: { on: true, pct: 25 },
    odds: { on: true, points: 10 },
    fills: { on: true },
    calls: { on: true },
    walletMoves: { on: true },
  },
  presets: {
    closePercents: [...PRESETS.closePercents],
    marginStepUsd: PRESETS.marginStepUsd,
    stopDistancePct: PRESETS.stopDistancePct,
    targetDistancePct: PRESETS.targetDistancePct,
    buyMoreUsd: PRESETS.buyMoreUsd,
    openMarginUsd: PRESETS.openMarginUsd,
    openLeverage: PRESETS.openLeverage,
    swapUsd: PRESETS.swapUsd,
    copyMarginUsd: 25,
    copyMaxLeverage: 5,
  },
  voice: { mic: 'glasses' },
  trading: { maxOrderUsd: TRADE.defaultMaxOrderUsd },
  lens: { tips: 'auto' },
}

/** Stored settings may predate a field: fill gaps from the defaults, drop anything invalid. */
export function readGlassesSettings(raw: unknown): GlassesSettings {
  const value = (raw ?? {}) as Partial<Record<keyof GlassesSettings, Record<string, unknown>>>
  const alerts = AlertSettingsSchema.safeParse({ ...DEFAULT_GLASSES_SETTINGS.alerts, ...value.alerts })
  const presets = PresetsSchema.safeParse({ ...DEFAULT_GLASSES_SETTINGS.presets, ...value.presets })
  const voice = VoiceSettingsSchema.safeParse({ ...DEFAULT_GLASSES_SETTINGS.voice, ...value.voice })
  const trading = TradeLimitsSchema.safeParse({ ...DEFAULT_GLASSES_SETTINGS.trading, ...value.trading })
  const lens = LensSettingsSchema.safeParse({ ...DEFAULT_GLASSES_SETTINGS.lens, ...value.lens })
  return {
    alerts: alerts.success ? alerts.data : DEFAULT_GLASSES_SETTINGS.alerts,
    presets: presets.success ? presets.data : DEFAULT_GLASSES_SETTINGS.presets,
    voice: voice.success ? voice.data : DEFAULT_GLASSES_SETTINGS.voice,
    trading: trading.success ? trading.data : DEFAULT_GLASSES_SETTINGS.trading,
    lens: lens.success ? lens.data : DEFAULT_GLASSES_SETTINGS.lens,
  }
}

// ── Watchlist ───────────────────────────────────────────────────────────────

/** A one-time price alert on a watched item. Coins: USD. Markets: the outcome's price (0–1). */
export interface PriceAlert {
  id: string
  direction: 'above' | 'below'
  value: number
  /** When it fired; it stays quiet until it is turned back on. */
  firedAt: number | null
}

export type WatchItem =
  | { id: string; kind: 'coin'; symbol: string; alerts: PriceAlert[] }
  | {
      id: string
      kind: 'market'
      tokenId: string
      outcome: string
      /** The market's question ("Will BTC hit $150k in 2026?"). */
      title: string
      url: string
      icon: string | null
      endsAt: number | null
      alerts: PriceAlert[]
    }

export interface WatchQuote {
  itemId: string
  /** Coins: USD mid. Markets: the outcome's price (0–1). Null until the first read. */
  price: number | null
  /** Coins: 24-hour change as a fraction. Markets: 24-hour change in price (0–1 scale). */
  change24h: number | null
  /** The market has resolved or closed: no more odds. */
  closed?: boolean
}

/** A search result the website can add to the watchlist. */
export type WatchCandidate =
  | { kind: 'coin'; symbol: string; price: number | null }
  | {
      kind: 'market'
      tokenId: string
      outcome: string
      title: string
      url: string
      icon: string | null
      endsAt: number | null
      price: number | null
    }

/** An alert that fired, as the website shows it (a toast) and the glasses show it (a card). */
export interface AlertNotice {
  title: string
  /** The lens's short lines. */
  lines: string[]
  /** The same alert as one sentence, for a toast ("Sold 0.003 BTC at $58,783 · $178"). */
  summary?: string
  /** A newer notice with the same key replaces this one instead of stacking. */
  replaces?: string
  /** What it's about, for the website's toast: the coin's icon, the app's badge, the colour. */
  about?: NoticeAbout
  at: number
}

/** The subject of a notice: a coin (or market) on an app, and whether it's good, bad or a warning. */
export interface NoticeAbout {
  symbol?: string
  venue?: VenueId
  mode?: Mode
  tone?: 'up' | 'down' | 'warn'
}
