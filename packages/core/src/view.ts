import { z } from 'zod'
import { CardChartSchema, CardLineSchema, LensIconSchema } from './card'
import { LensLayoutSchema } from './lens-layout'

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
  /** Detail's chart, drawn in the band under the first two lines from the card's numbers. */
  picture: CardChartSchema.optional(),
  /** An alert's icon, at the right of its first two lines. */
  icon: LensIconSchema.optional(),
  /** With a picture or an icon: the full text, shown instead when the glasses can't draw the image. */
  textOnly: z.array(CardLineSchema).max(4).optional(),
  /** Lens 3.0: the screen's pieces (big number, bars, ring…). Its body lines stay the text twin. */
  layout: LensLayoutSchema.optional(),
})
export type GlassView = z.infer<typeof GlassViewSchema>
