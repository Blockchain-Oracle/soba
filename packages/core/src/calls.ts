import { z } from 'zod'

/**
 * Trading calls from Telegram: a tip someone posted ("SOL long 3x, entry 182,
 * SL 175, TP 195 / 205"), read into a ticket the glasses can copy with a tap.
 * The bot reads and reports; trades only ever go through Sōba and a tap.
 */

export const CALLS = {
  /** A call stays on the glasses this long unless it is copied or ignored. */
  armedMs: 4 * 60 * 60_000,
  /** At most this many calls on the deck (newest first). */
  maxOnDeck: 3,
  /** How long a call's outcome (first target or stop) is tracked for the scorecard. */
  trackForMs: 7 * 24 * 60 * 60_000,
  /** One-time Telegram link codes (deep link `?start=`) last this long. */
  linkCodeTtlMs: 10 * 60_000,
  /** A call older than this when it arrives (an old forward) is shown, but not offered to copy. */
  staleCallMs: 24 * 60 * 60_000,
  /** Daily summary hours offered (the person's own time zone). */
  summaryHours: [7, 8, 9, 12, 18, 20, 21, 22],
} as const

/** What the call parser returns: one trade, or "this isn't a call". */
export const TicketSchema = z.object({
  symbol: z.string().min(1).max(20),
  side: z.enum(['long', 'short']),
  leverage: z.number().positive().nullable(),
  /** Entry range; both equal for a single price; both null for "at market". */
  entryLow: z.number().positive().nullable(),
  entryHigh: z.number().positive().nullable(),
  stop: z.number().positive().nullable(),
  /** Take-profit targets, in order. */
  targets: z.array(z.number().positive()),
})
export type Ticket = z.infer<typeof TicketSchema>

export type CallStatus = 'armed' | 'copied' | 'ignored' | 'expired'
/** Where the price went first after the call: its first target, its stop, neither yet. */
export type CallOutcome = 'open' | 'tp1' | 'stop' | 'expired' | 'untracked'
export type CallVia = 'forward' | 'direct' | 'guest' | 'channel'

/** A call as the website shows it. */
export interface CallDto {
  id: string
  via: CallVia
  source: { id: string | null; title: string; url: string | null }
  ticket: Ticket
  status: CallStatus
  outcome: CallOutcome
  /** The market price when the call arrived (the scorecard measures from here). */
  priceAtCall: number | null
  copy: { venue: string; mode: 'live' | 'test'; fillPrice: number | null; size: number | null } | null
  receivedAt: number
  outcomeAt: number | null
}

/** A caller's record from the calls you received: how often the first target came before the stop. */
export interface ScorecardDto {
  sourceId: string
  title: string
  url: string | null
  calls: number
  hits: number
  stops: number
  open: number
  /** hits / (hits + stops), or null before anything resolved. */
  hitRate: number | null
  /**
   * The average move of its resolved calls, entry to where they ended (the
   * first target or the stop), in the call's direction, before leverage:
   * 0.024 is +2.4%. Null before anything resolved with prices to measure.
   */
  avgResult: number | null
  lastCallAt: number
  /** A channel that sends you its calls by itself: it can be muted (its calls are still read and scored). */
  canMute: boolean
  muted: boolean
  /** A channel the bot reads that you don't follow yet: Follow brings its calls to you. */
  canFollow: boolean
}

export interface TelegramDto {
  /** The bot runs on this server (a token is set). */
  available: boolean
  /** Calls can be read (an OpenAI key is set). */
  parsing: boolean
  botUsername: string | null
  linked: {
    username: string | null
    name: string
    linkedAt: number
    consent: boolean
    receipts: boolean
    alerts: boolean
    dailySummary: boolean
    summaryHour: number
    timeZone: string | null
  } | null
}
