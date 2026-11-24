import { z } from 'zod'
import { CardSchema } from './card'
import { GlassViewSchema } from './view'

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
    appVersion: z.string(),
    launchSource: LaunchSourceSchema,
  }),
  /** The user confirmed a card action after the local read-back. */
  z.object({ t: z.literal('act'), cardId: z.string(), actionId: z.string(), requestId: z.string() }),
  /** Gestures the server cares about (push-to-talk). Navigation stays on the plugin. */
  z.object({ t: z.literal('gesture'), gesture: GestureSchema, cardId: z.string().optional() }),
  z.object({ t: z.literal('menu'), itemId: z.number().int().positive() }),
  /** What the lens shows now, for the website mirror. Sent only when it changes. */
  z.object({ t: z.literal('view'), view: GlassViewSchema }),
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
  /** Something that needs attention now (alert, call). Shown over the current card. */
  z.object({ t: z.literal('interrupt'), card: CardSchema }),
  /** Result of an `act`: done (with a receipt card) or failed (with a reason card). */
  z.object({
    t: z.literal('actStatus'),
    requestId: z.string(),
    status: z.enum(['done', 'failed']),
    card: CardSchema,
  }),
  z.object({ t: z.literal('pong'), at: z.number() }),
  z.object({ t: z.literal('error'), code: z.string(), message: z.string() }),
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
])
export type MirrorMessage = z.infer<typeof MirrorMessageSchema>
