import { z } from 'zod'
import { type AlertNotice, AlertSettingsSchema, TipsSchema } from './alerts'
import { CardSchema, ConditionSchema, ModeSchema } from './card'
import type { Portfolio, Ticker } from './portfolio'
import { GlassViewSchema } from './view'
import { MicSourceSchema, VOICE, VoiceStateSchema } from './voice'

/**
 * Messages on the single WebSocket between the glasses plugin and the API.
 * The plugin is a thin client: it renders cards and reports input. Keys,
 * venue calls and decisions all stay on the server.
 */

export const LaunchSourceSchema = z.enum(['appMenu', 'glassesMenu', 'unknown'])

export const GestureSchema = z.enum(['tap', 'double', 'up', 'down', 'long', 'release'])
export type Gesture = z.infer<typeof GestureSchema>

/** Plugin → API */
export const ClientMessageSchema = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('hello'),
    token: z.string().optional(),
    /** The phone's time zone (IANA), so times on the lens are the wearer's ("muted till 14:47"). */
    timeZone: z.string().max(64).optional(),
    /**
     * The sandbox's virtual glasses in a browser tab: signed in by the
     * visitor's guest cookie on the socket itself, never by a token.
     */
    web: z.boolean().optional(),
    /** A one-click join code from the website (`?join=` on the hosted plugin): sign in as that account. */
    join: z.string().max(32).optional(),
    /** On the wearer's face now (false: off, or in the case). Missing means worn. */
    worn: z.boolean().optional(),
    appVersion: z.string(),
    launchSource: LaunchSourceSchema,
  }),
  /** The user confirmed a card action after the local read-back. */
  z.object({
    t: z.literal('act'),
    cardId: z.string(),
    actionId: z.string(),
    requestId: z.string(),
    /** The terms the read-back showed (its action's `terms`): the server runs exactly these or says they changed. */
    terms: z.string().max(2000).optional(),
  }),
  /** Gestures the server cares about (push-to-talk). Navigation stays on the plugin. */
  z.object({ t: z.literal('gesture'), gesture: GestureSchema, cardId: z.string().optional() }),
  z.object({ t: z.literal('menu'), itemId: z.number().int().positive() }),
  /** Phone page: mute alerts for ALERTS.muteMs, or unmute now. */
  z.object({ t: z.literal('mute'), on: z.boolean() }),
  /** What the lens shows now, for the website mirror. Sent only when it changes. */
  z.object({ t: z.literal('view'), view: GlassViewSchema }),
  /**
   * Hold to talk: on when the mic opens, off when it closes (release, tap, or
   * the time limit). The audio itself travels as binary frames in between.
   */
  z.object({ t: z.literal('voice'), on: z.boolean() }),
  /** Double-tap while listening or thinking: drop the spoken command, nothing is sent. */
  z.object({ t: z.literal('voiceCancel') }),
  /**
   * The glasses went on or came off (the Even app's wearing sensor). Off, they
   * count as not there: the account's apps stop being read for them and alerts
   * go to Telegram; back on, the lens gets a fresh Home and "While away".
   */
  z.object({ t: z.literal('worn'), on: z.boolean() }),
  /** The sandbox's virtual glasses: typed words, read exactly as if they were heard. */
  z.object({ t: z.literal('say'), text: z.string().trim().min(1).max(VOICE.typedMaxChars) }),
  /** Phone page: which microphone voice uses. */
  z.object({ t: z.literal('mic'), source: MicSourceSchema }),
  z.object({ t: z.literal('ping'), at: z.number() }),
  /** The wearer skipped a shortcut's proposal (its card's `skip` id): nothing runs, Activity says Skipped. */
  z.object({ t: z.literal('skip'), actionId: z.string().max(120) }),
  /** The lens's Activity reached its end: the page after this cursor (the server's, as it gave it). */
  z.object({ t: z.literal('activityOlder'), cursor: z.string().max(400) }),
  /** Phone page: switch a shortcut on or off. */
  z.object({ t: z.literal('shortcut'), id: z.string().max(64), on: z.boolean() }),
])
export type ClientMessage = z.infer<typeof ClientMessageSchema>

/** A shortcut as the phone page lists it. */
export const ShortcutSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** "When ETH liq under 5% → close 50%" */
  sentence: z.string(),
  on: z.boolean(),
})
export type ShortcutSummary = z.infer<typeof ShortcutSummarySchema>

/**
 * One event in the lens's Activity (final spec, "Activity list and record"):
 * a trade, a skipped or expired proposal, a fill or a batch of fills. The
 * server words it; the lens adds the age and the pointer. Events are never
 * deleted by skipping, dismissing or seeing them.
 */
export const LensActivitySchema = z.object({
  /** The Activity row's id (a batch of fills: its newest fill's). */
  id: z.string(),
  at: z.number(),
  /** trade · fill · fills · shortcut · alert · call · swap · send · move · other */
  kind: z.string().max(16),
  /** The event's own network and account (a record never takes the network being browsed now). */
  mode: ModeSchema.optional(),
  account: z.string().max(48).optional(),
  /** done · partial · failed · skipped · expired · proposed · pending · notified · seen */
  status: z.string().max(16).optional(),
  /** The list row after its age: "NEAR · close 25% · done", "ETH · bought 0.0018", "12 ETH fills". */
  row: z.string().max(40),
  /** The record's header, before the network: "NEAR close", "ETH fill", "Fills". */
  head: z.string().max(24),
  /** The record, up to three lines; the last names the venue and account. */
  lines: z.array(z.string().max(60)).max(3),
  /** The holding it's about, when it's still open: the record offers View position. */
  cardId: z.string().optional(),
  /** The app (connection id) it happened on: an app's History lists only its own. */
  app: z.string().max(64).optional(),
  /** A proposal still waiting for its yes: its card on the lens and its deadline. */
  proposal: z.object({ cardId: z.string(), expiresAt: z.number() }).optional(),
  /** How many fills a batch stands for (more than `fills` lists when it's long). */
  count: z.number().int().optional(),
  /** A batch of fills: each one, newest first (the record offers View fills). */
  fills: z
    .array(z.object({ id: z.string(), at: z.number(), text: z.string().max(40) }))
    .max(40)
    .optional(),
})
export type LensActivity = z.infer<typeof LensActivitySchema>

/** API → plugin */
export const ServerMessageSchema = z.discriminatedUnion('t', [
  /** Not linked yet: show the code the user types on the website. */
  z.object({
    t: z.literal('pair'),
    userCode: z.string(),
    verifyUrl: z.string(),
    expiresAt: z.number(),
  }),
  /** Linking finished: store this token and send it in every hello. */
  z.object({ t: z.literal('session'), token: z.string(), name: z.string().optional() }),
  /** The glasses were unlinked (from the glasses or the website): forget the token. */
  z.object({ t: z.literal('unlinked') }),
  /** The full ordered set of cards. Index 0 is the session card. */
  z.object({ t: z.literal('deck'), cards: z.array(CardSchema), version: z.number() }),
  /**
   * Something that needs attention now (alert, call, a spoken command's answer).
   * Shown over the current card. `open` goes straight to that action's
   * read-back: a spoken trade is one tap from sending, never zero.
   */
  z.object({
    t: z.literal('interrupt'),
    card: CardSchema,
    open: z.string().optional(),
    /** This card ends a spoken command (its answer, or why not). Other interrupts wait until voice is done. */
    voice: z.boolean().optional(),
  }),
  /** A spoken command: the words so far while listening, then "thinking", then off. */
  z.object({ t: z.literal('voice'), state: VoiceStateSchema, text: z.string().max(400).optional() }),
  /**
   * The wearer said "yes": the read-back in front sends after a 5 s bar
   * (cancellable). The lens sends it, with the terms it shows; with no
   * read-back in front, nothing is sent and the lens says so.
   */
  z.object({ t: z.literal('voiceYes') }),
  /**
   * Result of an `act`: done (with its Result card) or failed (with a reason
   * card). `changed`: nothing was sent because the reviewed terms no longer
   * hold; `card` carries the replacement review (its first action, `actionId`).
   */
  z.object({
    t: z.literal('actStatus'),
    requestId: z.string(),
    status: z.enum(['done', 'failed', 'changed']),
    card: CardSchema,
    actionId: z.string().optional(),
  }),
  z.object({ t: z.literal('pong'), at: z.number() }),
  z.object({ t: z.literal('error'), code: z.string(), message: z.string() }),
  /** Trying Sōba (or not any more): remember it for the next start. */
  z.object({ t: z.literal('try'), on: z.boolean() }),
  /**
   * The lens's Activity, newest first (sent on connect and whenever something
   * lands). `older` appends a page asked for with `activityOlder`; `more` says
   * there is a page before the last one.
   */
  z.object({
    t: z.literal('activity'),
    items: z.array(LensActivitySchema).max(40),
    more: z.boolean().optional(),
    older: z.boolean().optional(),
    /** Where the page after this one starts (opaque; sent back with activityOlder). */
    cursor: z.string().max(400).optional(),
  }),
  /** Alert settings and mute, for the phone page. */
  z.object({
    t: z.literal('prefs'),
    mutedUntil: z.number().nullable(),
    alerts: AlertSettingsSchema,
    /** Voice's microphone; voice is off on this server when `voice` is false (no speech key). */
    mic: MicSourceSchema.optional(),
    voice: z.boolean().optional(),
    /** Gesture hints on the lens: auto (full for the first sessions), always full, or short. */
    tips: TipsSchema.optional(),
    /** Telegram is linked: alerts and requests go there while the glasses are off. */
    telegram: z.boolean().optional(),
  }),
  /** A proposal ended away from the lens: it expired, or was answered elsewhere (Telegram). */
  z.object({
    t: z.literal('withdraw'),
    cardId: z.string(),
    reason: z.enum(['expired', 'handled']).optional(),
  }),
  /** The user's shortcuts, for the phone page (sent on connect and whenever they change). */
  z.object({ t: z.literal('shortcuts'), items: z.array(ShortcutSummarySchema).max(60) }),
  /** The connected apps and their health, for the phone page. */
  z.object({
    t: z.literal('apps'),
    mode: ModeSchema,
    apps: z.array(
      z.object({
        venue: z.string(),
        connectionId: z.string().optional(),
        login: z.string().optional(),
        condition: ConditionSchema.optional(),
        warnings: z.array(z.string()).optional(),
        /** Money isn't where it trades: the line, and that Add money fixes it. */
        money: z.object({ copy: z.string().max(80), fixCopy: z.string().max(40).nullable() }).optional(),
        health: z.enum(['connecting', 'live', 'stale', 'error']),
        valueUsd: z.number().nullable(),
      }),
    ),
  }),
])
export type ServerMessage = z.infer<typeof ServerMessageSchema>

/** The numbers behind the session card, for the website (live while glasses are open). */
export const SessionSummarySchema = z.object({
  pnlUsd: z.number(),
  positions: z.number().int(),
  apps: z.number().int(),
  valueUsd: z.number().nullable(),
  at: z.number(),
})
export type SessionSummary = z.infer<typeof SessionSummarySchema>

/** API → website mirror (signed-in browser). */
export const MirrorMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('view'), view: GlassViewSchema, at: z.number() }),
  z.object({ t: z.literal('presence'), glasses: z.enum(['online', 'offline']), at: z.number() }),
  z.object({ t: z.literal('summary'), summary: SessionSummarySchema }),
  /** Everything the user holds in the current mode, refreshed live (at most every 2 s). */
  z.object({
    t: z.literal('portfolio'),
    portfolio: z.custom<Portfolio>((v) => typeof v === 'object' && v !== null),
  }),
  /** The user switched Live / Practice (in another tab or on the glasses). */
  z.object({ t: z.literal('mode'), mode: ModeSchema }),
  /** Something new in Activity (a fill, a receipt): refetch it. */
  z.object({ t: z.literal('activity'), at: z.number() }),
  /** The public demo: the deck its glasses would show right now (the landing lens draws it). */
  z.object({ t: z.literal('deck'), cards: z.array(CardSchema), at: z.number() }),
  /** An alert fired (shown as a toast; it is in Activity too). */
  z.object({
    t: z.literal('alert'),
    alert: z.custom<AlertNotice>((v) => typeof v === 'object' && v !== null),
  }),
  /** Alerts were muted or unmuted, or glasses settings changed (from the glasses, the phone page or another tab). */
  z.object({ t: z.literal('prefs'), mutedUntil: z.number().nullable() }),
  /** The watchlist or its alerts changed somewhere else (a spoken alert): refetch it. */
  z.object({ t: z.literal('watchlist'), at: z.number() }),
  /** Shortcuts changed somewhere else (the phone page, voice, one switching itself off): refetch them. */
  z.object({ t: z.literal('shortcuts'), at: z.number() }),
  /** The public demo: the live market strip. */
  z.object({ t: z.literal('ticker'), ticker: z.custom<Ticker>((v) => typeof v === 'object' && v !== null) }),
])
export type MirrorMessage = z.infer<typeof MirrorMessageSchema>
