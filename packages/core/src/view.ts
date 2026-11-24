import { z } from 'zod'
import { CardLineSchema } from './card'

/**
 * Exactly what is on the lens right now: one header line split left/right,
 * up to four body lines and a hint. The plugin renders it and reports it, so
 * the website mirror shows the same text the wearer sees.
 */
export const FreshnessSchema = z.enum(['live', 'stale', 'offline'])
export type Freshness = z.infer<typeof FreshnessSchema>

export const GlassViewSchema = z.object({
  headerLeft: z.string(),
  headerRight: z.string(),
  body: z.array(CardLineSchema).max(4),
  hint: z.string(),
  freshness: FreshnessSchema,
})
export type GlassView = z.infer<typeof GlassViewSchema>
