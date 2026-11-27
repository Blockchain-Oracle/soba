import { z } from 'zod'
import type { Fix } from './graph'
import { VENUE_IDS } from './venues'

/** Live = real account, Test = the provider's demo/testnet. Every card says which. */
export const ModeSchema = z.enum(['live', 'test'])
export type Mode = z.infer<typeof ModeSchema>

export const ToneSchema = z.enum(['bright', 'normal', 'dim'])
export type Tone = z.infer<typeof ToneSchema>

export const CardLineSchema = z.object({
  text: z.string(),
  tone: ToneSchema.default('normal'),
  /** A short column at the line's right edge: a Home row's sparkline ("▃▄▄▅▇▆▇█"). */
  trail: z.string().max(16).optional(),
})
export type CardLine = z.infer<typeof CardLineSchema>

/**
 * A preset action on a card. `confirm` is the read-back the glasses show before
 * the user taps to send. Navigation and read-back happen locally on the plugin so
 * they feel instant; only the final tap goes to the server.
 */
export const ConditionSchema = z.object({
  id: z.string(),
  copy: z.string().max(40),
  fix: z
    .string()
    .transform((v) => v as Fix)
    .nullable(),
  fixCopy: z.string().nullable(),
  show: z.literal('dim'),
  noFix: z.string().optional(),
  app: z.enum(VENUE_IDS),
  network: z.enum(['real', 'practice']),
  connectionId: z.string().optional(),
})
const CardActionBaseSchema = z.object({
  blocked: ConditionSchema.optional(),
  id: z.string(),
  label: z.string().max(48),
  confirm: z.array(CardLineSchema).max(4),
  /** A short name for this size ("2%"), kept for the website's lists. */
  tag: z.string().max(12).optional(),
  /**
   * What Tap does on the read-back, named: "send", "set stop", "set target",
   * "apply", "remove", "add stops", "resume", "unlink", "ignore".
   * The hint says it ("Tap: set stop · Double-tap: cancel"). Default "send".
   */
  verb: z.string().max(14).optional(),
  /** The exact action in one line, for the Sending screen: "Close 25% · 105 NEAR". */
  summary: z.string().max(60).optional(),
  /**
   * What this action acts on when its card holds several (the watchlist's
   * "BTC"): the review and Sending headers name it instead of the card.
   */
  target: z.string().max(14).optional(),
  /**
   * The terms the read-back shows, frozen: quantity at venue precision, trigger
   * prices, the positions a bulk action covers. The lens sends them back with
   * the tap and the server refuses to run anything else (final spec, "Reviewed terms").
   */
  terms: z.string().max(2000).optional(),
  /**
   * Lens 3.0's read-back (plan R7, Codex review): what changes, as before → after
   * from the same frozen numbers as the terms (never a guess), and the price it
   * would fill near, shown faint under the terms. The confirm lines stay the terms.
   */
  review: z
    .object({
      rows: z
        .array(z.object({ label: z.string().max(8), before: z.string().max(12), after: z.string().max(16) }))
        .max(1),
      price: z.string().max(40).optional(),
      /** A stop or target: where it lands between liquidation, entry and the mark (the ladder). */
      levels: z
        .array(z.object({ label: z.string().max(12), price: z.number(), key: z.boolean().optional() }))
        .max(4)
        .optional(),
      mark: z.number().optional(),
    })
    .optional(),
})
export const CardActionSchema = CardActionBaseSchema.extend({
  /**
   * Other sizes of the same action (preset values only), lower to higher. On
   * the read-back a swipe moves between them; line 4 names the unit.
   */
  variants: z.array(CardActionBaseSchema).max(3).optional(),
  /** What a swipe changes on the read-back, for its fourth line: "stop distance" → "Swipe up/down: stop distance". */
  unit: z.string().max(20).optional(),
  /** How many of `variants` come before this action (lower values): the read-back's order is low to high. */
  lower: z.number().int().min(0).max(3).optional(),
})
export type CardAction = z.infer<typeof CardActionSchema>
export type CardActionVariant = z.infer<typeof CardActionBaseSchema>

const knownCardKind = z.enum([
  'setup',
  'linked',
  'session',
  'position',
  'account',
  'prediction',
  'watch',
  'wallet',
  'call',
  'alert',
  'receipt',
  'notice',
  /** A coin's last 24 hours of trading, from Nansen. */
  'market',
  /** One connected app's home on the lens: its total, its reason or New trade, its holdings (R6-6). */
  'app',
  /** What needs the wearer now, across apps, each row opening its fix. */
  'needs',
])
export const CardKindSchema = knownCardKind.or(z.string().transform(() => 'notice' as const))
export type CardKind = z.infer<typeof CardKindSchema>

/**
 * How a card reads as one row of the lens's Home table (Lens 2.0, plan §R5.3):
 * "ETH S25x  ▲676%  liq 16%". Only cards that belong on Home have one
 * (positions, bets); the server ranks them so the riskiest come first.
 */
export const CardRowSchema = z.object({
  /** The row as it reads, after the pointer: "BTC short · +2.5% on margin", "ETH short · liq 4% away". */
  text: z.string().max(60),
  /** Brighter on Home: close to liquidation, no stop, a won bet, an expiring approval. */
  needs: z.boolean().optional(),
  /** Inside the liquidation warning distance: counted in Home's header ("2 near liq"). */
  nearLiq: z.boolean().optional(),
  /** Lower comes first on Home. */
  rank: z.number(),
  /**
   * Lens 3.0's gauge for this row (plan R7): a position's distance from
   * liquidation (and whether a stop protects it), a bet's price and its move
   * since entry. Lists draw a bar or a meter from it; the words stay the twin.
   */
  gauge: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('liq'), pct: z.number(), stop: z.boolean() }),
      z.object({
        kind: z.literal('odds'),
        price: z.number().min(0).max(1),
        move: z.number().optional(),
        outcome: z.string().max(16),
      }),
    ])
    .optional(),
})
export type CardRow = z.infer<typeof CardRowSchema>
export type CardGauge = NonNullable<CardRow['gauge']>

/**
 * What a card's chart is drawn from (Lens 2.0 pictures, plan §R5.4): a
 * position's last hour, a bet's last day. The glasses and the website draw the
 * same pixels from it, so it carries numbers, never an image.
 */
export const CardChartSchema = z.object({
  /** Closing prices, oldest first, evenly spaced (a position: 1 min over the last hour; a bet: 1 h over a day). */
  closes: z.array(z.number()).max(240),
  /** Lines across the chart: entry, stop, liquidation, target, a bet's average price. */
  levels: z
    .array(z.object({ label: z.string().max(6), price: z.number() }))
    .max(5)
    .default([]),
  /** What the line covers, for its corner: "1h", "24h". */
  span: z.string().max(6),
  /** One short line over the chart ("liq 35% away · ~12 min"). */
  caption: z.string().max(40).optional(),
  /** Bets are priced 0–1 and read in cents. */
  unit: z.enum(['usd', 'cents']).default('usd'),
})
export type CardChart = z.infer<typeof CardChartSchema>

/**
 * What an alert is about, as a 48×48 icon at the right of its first two lines
 * (g2-kit's drawn icons): close to liquidation, a move up or down, a price you set.
 */
export const LensIconSchema = z.enum(['warning', 'up', 'down', 'bell', 'check', 'clock', 'cross'])
export type LensIcon = z.infer<typeof LensIconSchema>

/**
 * Where a row of a list screen goes (an app's home, Needs you): a holding's
 * Detail, straight to a review, a short list of coins to trade, this app's
 * history, or a few lines that say what to do (a fix that lives on the website).
 * Rows name cards by id, so the lens always opens what is there now.
 */
export const EntryGoSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('card'), id: z.string().max(160) }),
  z.object({ to: z.literal('action'), card: z.string().max(160), action: z.string().max(160) }),
  z.object({ to: z.literal('pick'), title: z.string().max(32), ids: z.array(z.string().max(160)).max(8) }),
  z.object({ to: z.literal('history'), app: z.string().max(64) }),
  z.object({
    to: z.literal('say'),
    title: z.string().max(32),
    lines: z.array(z.string().max(60)).min(1).max(4),
  }),
])
export type EntryGo = z.infer<typeof EntryGoSchema>

/** One row of a list screen: its words and where Tap goes (none: it only informs). */
export const CardEntrySchema = z.object({
  /** Stable, so the pointer stays on the same row when the list changes. */
  id: z.string().max(160),
  text: z.string().max(60),
  /** Brighter: it needs the wearer (no stop near liquidation, a won bet, a reason it can't trade). */
  needs: z.boolean().optional(),
  go: EntryGoSchema.optional(),
})
export type CardEntry = z.infer<typeof CardEntrySchema>

const knownCard = z.object({
  id: z.string(),
  kind: CardKindSchema,
  /** Left of the header line, e.g. "Hyperliquid". */
  title: z.string(),
  mode: ModeSchema.optional(),
  /** A visitor trying Sōba: its practice accounts lent to them (the header says Try). */
  trying: z.literal(true).optional(),
  /** Epoch ms of the underlying data; the plugin formats age locally ("3s"). */
  asOf: z.number().optional(),
  /** How old the data may get before the lens says STALE (default FRESHNESS.staleAfterMs). */
  staleAfterMs: z.number().int().positive().optional(),
  body: z.array(CardLineSchema).min(1).max(4),
  hint: z.string().optional(),
  actions: z.array(CardActionSchema).max(8).default([]),
  /** This card as a row of the Home table (positions, bets). */
  row: CardRowSchema.optional(),
  /** A short figure for a header: the session's total worth ("$4.73M"), an app's own value. */
  stat: z.string().max(16).optional(),
  /** Its chart, for Detail (positions and bets). */
  chart: CardChartSchema.optional(),
  /** An alert's icon. */
  icon: LensIconSchema.optional(),
  /** A list screen's rows (an app's home, Needs you), in order. */
  entries: z.array(CardEntrySchema).max(24).optional(),
  /** Why this app can't trade now, in a few words ("Read-only"): its Home row says it. */
  off: z.string().max(40).optional(),
  /** The app (connection id) a holding, coin or order list belongs to: it lives in that app's home. */
  app: z.string().max(64).optional(),
  /** The session card: today's change since midnight, in dollars (Home's header). */
  todayUsd: z.number().optional(),
  /**
   * The session card: the day's P/L as it went (oldest first, at most 64 points)
   * from `from` to `to` (epoch ms), for More ▸ Today's arc. The glasses label
   * the times in their own clock.
   */
  day: z
    .object({ points: z.array(z.number()).max(64), from: z.number(), to: z.number() })
    .optional(),
  /** Lens 3.0: the app a card belongs to, for its mark (Home rows, the Apps strip). */
  venue: z.enum(VENUE_IDS).optional(),
  /** Lens 3.0: Detail's four numbers (Mark, P/L, Size, To liq), label and value. */
  facts: z
    .array(z.tuple([z.string().max(16), z.string().max(20)]))
    .max(4)
    .optional(),
  /** Sent when the wearer skips this card (a shortcut's proposal: History records it as skipped). */
  skip: z.string().max(120).optional(),
  /** What the card holds, for Actions' header: "BTC short", "Bet". Default: the title. */
  subject: z.string().max(32).optional(),
  /** What an action acts on, for the review, sending and result headers: "NEAR", "bet", "perps". */
  target: z.string().max(24).optional(),
  /** Venue and account, for the Sending screen: "Hyperliquid", "Hyperliquid · …4f2a". */
  account: z.string().max(48).optional(),
  /** A proposal's deadline (epoch ms, server-owned): "24s left", "Not sent · 24s". */
  expiresAt: z.number().optional(),
  /** A Result's status word, right of its header: Done, Partly done, Accepted, Waiting, Not sent, Unknown, Skipped. */
  status: z.string().max(16).optional(),
  /** A notice's second choice opens this card's Detail ("View position"); without it, "View activity". */
  opens: z.string().max(160).optional(),
  /** A Result's Activity record, when saved: Tap opens it. */
  record: z.string().max(64).optional(),
  /**
   * An order filled outside Sōba, as numbers: the lens batches a burst of them
   * into one frame and adds them up ("Bought 0.0054 ETH · $9.12 in all").
   */
  fill: z
    .object({
      coin: z.string().max(32),
      side: z.enum(['buy', 'sell']),
      size: z.number(),
      valueUsd: z.number().nullable(),
    })
    .optional(),
})
/** A newer server can add card kinds without giving older clients unfamiliar actions. */
export const CardSchema = z.preprocess((input) => {
  if (typeof input !== 'object' || input === null || !('kind' in input)) return input
  if (typeof input.kind !== 'string' || knownCardKind.safeParse(input.kind).success) return input
  const card = input as Record<string, unknown>
  return {
    id: card.id,
    kind: 'notice',
    title: card.title,
    ...('mode' in card && { mode: card.mode }),
    ...('trying' in card && { trying: card.trying }),
    body: card.body,
    actions: [],
  }
}, knownCard)
export type Card = z.infer<typeof CardSchema>

/**
 * A card trimmed to the lens's limits. The plugin drops a whole message when
 * one card breaks a limit (`socket.ts`), so one long watchlist or a long bet
 * name must never freeze Home: lists keep their first items, texts end in "…".
 * Returns the same object when it already fits.
 */
export function fitCard(card: Card): Card {
  let value: unknown = card
  for (let pass = 0; pass < 8; pass++) {
    const parsed = CardSchema.safeParse(value)
    if (parsed.success) return value as Card
    if (value === card) value = structuredClone(card)
    let trimmed = false
    for (const issue of parsed.error.issues) {
      if (issue.code === 'too_big' && typeof issue.maximum === 'number')
        trimmed = trimAt(value, issue.path, issue.maximum) || trimmed
    }
    if (!trimmed) return card
  }
  return value as Card
}

function trimAt(root: unknown, path: PropertyKey[], max: number): boolean {
  if (path.length === 0) return false
  let parent = root as Record<PropertyKey, unknown>
  for (const key of path.slice(0, -1)) {
    const next = parent?.[key]
    if (typeof next !== 'object' || next === null) return false
    parent = next as Record<PropertyKey, unknown>
  }
  const key = path[path.length - 1] as PropertyKey
  const leaf = parent[key]
  if (typeof leaf === 'string' && leaf.length > max) {
    parent[key] = max > 1 ? `${leaf.slice(0, max - 1).trimEnd()}…` : leaf.slice(0, max)
    return true
  }
  if (Array.isArray(leaf) && leaf.length > max) {
    parent[key] = leaf.slice(0, max)
    return true
  }
  return false
}
