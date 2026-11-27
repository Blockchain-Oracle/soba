import { z } from 'zod'
import { LensIconSchema, ToneSchema } from './card'
import { VENUE_IDS } from './venues'

/**
 * Lens 3.0 (plan R7, Part A; context/product-fidelity/48-lens-3.md): what a
 * screen shows beyond its words, as numbers the frame plan draws. Each kind
 * is one of the pieces Abu picked on the pick board.
 *
 * A view keeps its four body lines as the text twin. When the glasses refuse
 * images, or a template can't draw, the screen reads fully in text.
 */

/** One row of a list: words on the left, a value on the right, an app's mark, a gauge 0–1. */
export const LensRowSchema = z.object({
  text: z.string().max(64),
  value: z.string().max(24).optional(),
  venue: z.enum(VENUE_IDS).optional(),
  /** A bar's fill, 0–1: distance from liquidation for positions, the price for bets. */
  fill: z.number().min(0).max(1).optional(),
  /** A short flag after the value ("no stop", "+6c"). */
  tag: z.string().max(14).optional(),
  tone: ToneSchema.default('normal'),
})
export type LensRow = z.infer<typeof LensRowSchema>

const Fact = z.tuple([z.string().max(16), z.string().max(20)])
const selected = z.number().int().min(-1)

/** An app on the strip: fine, worth a look, needs you, read-only, switched off, or not connected yet. */
/** `wait`: its balances aren't read yet (drawn "..."), never "ok" before Sōba knows. */
export const AppStateSchema = z.enum(['ok', 'watch', 'act', 'read', 'off', 'add', 'wait'])
export type AppState = z.infer<typeof AppStateSchema>

export const LensLayoutSchema = z.discriminatedUnion('kind', [
  /** Home: today's P/L in dot digits beside the apps (d1). */
  z.object({
    kind: z.literal('home'),
    big: z.string().max(10),
    caption: z.string().max(32),
    sub: z.string().max(32).optional(),
    rows: z.array(LensRowSchema).max(4),
    selected,
  }),
  /** Needs you and an app's positions: a bar for distance to liquidation (d5). */
  z.object({ kind: z.literal('bars'), rows: z.array(LensRowSchema).max(4), selected }),
  /** Bets: a YES meter, the price, the move since entry (d13). */
  z.object({
    kind: z.literal('odds'),
    rows: z.array(LensRowSchema).max(3),
    selected,
    /** Bets page by three ("1-3/7"); the text twin keeps its own count. */
    page: z.string().max(12).optional(),
  }),
  /** Every app's mark with its state, the chosen one described under it (d3). */
  z.object({
    kind: z.literal('strip'),
    apps: z.array(z.object({ venue: z.enum(VENUE_IDS), state: AppStateSchema })).max(8),
    selected,
    lines: z.array(z.string().max(60)).max(2),
  }),
  /** A frame: the danger card (d6), a shortcut's countdown (d8), a Telegram call (d21). */
  z.object({
    kind: z.literal('frame'),
    style: z.enum(['danger', 'countdown', 'call']),
    icon: LensIconSchema.optional(),
    pills: z.array(z.string().max(16)).max(2),
    title: z.string().max(20),
    /** Two lines on a frame with choices; a call (no choices: Tap opens its copies) takes three. */
    lines: z.array(z.string().max(60)).max(3),
    choices: z.array(z.string().max(32)).max(2),
    selected,
    /** The countdown's bar: seconds left of its total. */
    left: z.number().optional(),
    total: z.number().optional(),
  }),
  /** One position near liquidation: a ring that empties as price nears it (d7). */
  z.object({
    kind: z.literal('ring'),
    pct: z.number(),
    /** The distance a full ring stands for, in %. */
    scale: z.number().positive(),
    caption: z.string().max(20),
    facts: z.array(Fact).max(4),
  }),
  /** Detail: the chart (the view's picture) over four numbers (d11). */
  z.object({ kind: z.literal('detail'), facts: z.array(Fact).max(4) }),
  /**
   * The read-back: sizes (d10), what changes as before → after in large type
   * (d9), the price faint and lower (Abu). The terms themselves are the view's
   * body lines, shown whole and exact (Codex review): the template adds, never replaces.
   */
  z.object({
    kind: z.literal('review'),
    sizes: z.object({ options: z.array(z.string().max(8)).max(4), selected }).optional(),
    change: z
      .object({ label: z.string().max(8), before: z.string().max(12), after: z.string().max(16) })
      .optional(),
    price: z.string().max(40).optional(),
  }),
  /**
   * Setting a stop or target: where it sits between liquidation, entry and the
   * mark (d12). Beside it, the review's terms (the view's body), whole; with no
   * terms, `facts`. A term too long for the column sends the screen back to classic.
   */
  z.object({
    kind: z.literal('ladder'),
    levels: z.array(z.object({ label: z.string().max(12), price: z.number(), tone: ToneSchema })).max(4),
    mark: z.number(),
    facts: z.array(Fact).max(4).optional(),
  }),
  /** A wallet swap or send, read back before the wallet asks (d15w). */
  z.object({
    kind: z.literal('swap'),
    venue: z.enum(VENUE_IDS).optional(),
    big: z.array(z.string().max(20)).max(2),
    lines: z.array(z.string().max(60)).max(2),
  }),
  /** Ask: the words as they're heard, then what they'll do (d14). */
  z.object({
    kind: z.literal('voice'),
    said: z.string().max(140),
    listening: z.boolean(),
    lines: z.array(z.string().max(60)).max(2),
  }),
  /** While away: a dot-matrix clock and what happened (d15), the session timer (d20). */
  z.object({
    kind: z.literal('away'),
    /** The list's title: "While you were away" unless it says otherwise ("Still open"). */
    title: z.string().max(24).optional(),
    clock: z.string().max(5),
    date: z.string().max(24),
    notes: z.array(z.string().max(32)).max(2),
    items: z.array(z.object({ time: z.string().max(5), text: z.string().max(40) })).max(4),
    selected,
    session: z.string().max(48).optional(),
  }),
  /** Today: P/L across the session with the trades made from the glasses (d4). */
  z.object({
    kind: z.literal('arc'),
    points: z.array(z.number()).max(64),
    marks: z.array(z.object({ at: z.number().min(0).max(1), label: z.string().max(16) })).max(4),
    ticks: z.array(z.string().max(8)).max(3),
    session: z.string().max(48).optional(),
  }),
  /** Shortcuts: on or off, each with its whole rule under it, two to a page (d22). */
  z.object({
    kind: z.literal('checklist'),
    rows: z
      .array(
        z.object({
          name: z.string().max(24),
          rule: z.string().max(160),
          state: z.string().max(14),
          on: z.boolean(),
        }),
      )
      .max(3),
    selected,
    /** Shortcuts page by two ("1-2/7"); the text twin keeps its own count. */
    page: z.string().max(12).optional(),
  }),
  /** Link: the code large in a box (d16). */
  z.object({
    kind: z.literal('code'),
    code: z.string().max(12),
    url: z.string().max(32),
    /** The other way in, under the code ("Try · tap · practice, no sign-up"). */
    note: z.string().max(40),
    /** A quiet last line ("A new code every 10 min"). */
    foot: z.string().max(40).optional(),
  }),
  /** An app's money as bracketed panels (d17). */
  z.object({
    kind: z.literal('panels'),
    panels: z.array(z.object({ title: z.string().max(20), rows: z.array(Fact).max(3) })).max(3),
  }),
  /** How to use: the gestures spelled out in a box (d18). */
  z.object({
    kind: z.literal('legend'),
    lines: z.array(z.string().max(60)).max(2),
    rows: z
      .array(z.object({ gesture: z.string().max(16), mark: z.string().max(3), action: z.string().max(24) }))
      .max(4),
  }),
  /** Watchlist: a top line that steps through live prices every 2 s (d19). */
  z.object({
    kind: z.literal('pulse'),
    ticker: z.string().max(64),
    rows: z.array(LensRowSchema).max(4),
    selected,
  }),
])
export type LensLayout = z.infer<typeof LensLayoutSchema>
export type LensLayoutKind = LensLayout['kind']
