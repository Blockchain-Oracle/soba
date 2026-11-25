import { z } from 'zod'

/** Live = real account, Test = the provider's demo/testnet. Every card says which. */
export const ModeSchema = z.enum(['live', 'test'])
export type Mode = z.infer<typeof ModeSchema>

export const ToneSchema = z.enum(['bright', 'normal', 'dim'])
export type Tone = z.infer<typeof ToneSchema>

export const CardLineSchema = z.object({
  text: z.string(),
  tone: ToneSchema.default('normal'),
})
export type CardLine = z.infer<typeof CardLineSchema>

/**
 * A preset action on a card. `confirm` is the read-back the glasses show before
 * the user taps to send. Navigation and read-back happen locally on the plugin so
 * they feel instant; only the final tap goes to the server.
 */
export const CardActionSchema = z.object({
  id: z.string(),
  label: z.string().max(40),
  confirm: z.array(CardLineSchema).max(4),
})
export type CardAction = z.infer<typeof CardActionSchema>

export const CardKindSchema = z.enum([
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
])
export type CardKind = z.infer<typeof CardKindSchema>

export const CardSchema = z.object({
  id: z.string(),
  kind: CardKindSchema,
  /** Left of the header line, e.g. "Hyperliquid". */
  title: z.string(),
  mode: ModeSchema.optional(),
  /** Epoch ms of the underlying data; the plugin formats age locally ("3s"). */
  asOf: z.number().optional(),
  /** How old the data may get before the lens says STALE (default FRESHNESS.staleAfterMs). */
  staleAfterMs: z.number().int().positive().optional(),
  body: z.array(CardLineSchema).min(1).max(4),
  hint: z.string().optional(),
  actions: z.array(CardActionSchema).max(8).default([]),
})
export type Card = z.infer<typeof CardSchema>
