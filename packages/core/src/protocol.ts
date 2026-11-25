import { z } from 'zod'
import { type AlertNotice, AlertSettingsSchema } from './alerts'
import { CardSchema, ModeSchema } from './card'
import type { Portfolio, Ticker } from './portfolio'
import { GlassViewSchema } from './view'
import { MicSourceSchema, VoiceStateSchema } from './voice'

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
    /** Not linked, but watching the public demo: resume it after a reconnect. */
    demo: z.boolean().optional(),
    /** The phone's time zone (IANA), so times on the lens are the wearer's ("muted till 14:47"). */
    timeZone: z.string().max(64).optional(),
    appVersion: z.string(),
    launchSource: LaunchSourceSchema,
  }),
  /** The user confirmed a card action after the local read-back. */
  z.object({ t: z.literal('act'), cardId: z.string(), actionId: z.string(), requestId: z.string() }),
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
  /** Phone page: which microphone voice uses. */
  z.object({ t: z.literal('mic'), source: MicSourceSchema }),
  z.object({ t: z.literal('ping'), at: z.number() }),
])
export type ClientMessage = z.infer<typeof ClientMessageSchema>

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
  /** Result of an `act`: done (with a receipt card) or failed (with a reason card). */
  z.object({
    t: z.literal('actStatus'),
    requestId: z.string(),
    status: z.enum(['done', 'failed']),
    card: CardSchema,
  }),
  z.object({ t: z.literal('pong'), at: z.number() }),
  z.object({ t: z.literal('error'), code: z.string(), message: z.string() }),
  /** Watching the public demo (or not any more): remember it for the next start. */
  z.object({ t: z.literal('demo'), on: z.boolean() }),
  /** Alert settings and mute, for the phone page. */
  z.object({
    t: z.literal('prefs'),
    mutedUntil: z.number().nullable(),
    alerts: AlertSettingsSchema,
    /** Voice's microphone; voice is off on this server when `voice` is false (no speech key). */
    mic: MicSourceSchema.optional(),
    voice: z.boolean().optional(),
  }),
  /** The connected apps and their health, for the phone page. */
  z.object({
    t: z.literal('apps'),
    mode: ModeSchema,
    apps: z.array(
      z.object({
        venue: z.string(),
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
  /** The public demo: the live market strip. */
  z.object({ t: z.literal('ticker'), ticker: z.custom<Ticker>((v) => typeof v === 'object' && v !== null) }),
])
export type MirrorMessage = z.infer<typeof MirrorMessageSchema>
