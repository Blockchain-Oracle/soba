import { z } from 'zod'
import { USER_AGENT } from '../../net/user-agent'
import { builderCredentials } from './trading'

/**
 * Whether Polymarket accepts orders from where they are placed. Orders from
 * the glasses leave from this server, so the server's own address is what
 * counts; Polymarket answers for whoever calls the endpoint.
 */

const GEOBLOCK_URL = 'https://polymarket.com/api/geoblock'
const CACHE_MS = 60 * 60 * 1000

const GeoSchema = z.object({
  blocked: z.boolean(),
  country: z.string().optional(),
  region: z.string().optional(),
})
export type Geo = z.infer<typeof GeoSchema>

let cached: { at: number; geo: Geo | null } | null = null

export async function serverRegion(): Promise<Geo | null> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.geo
  let geo: Geo | null = null
  try {
    const response = await fetch(GEOBLOCK_URL, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(8_000),
    })
    const parsed = GeoSchema.safeParse(await response.json())
    geo = parsed.success ? parsed.data : null
  } catch {
    geo = null
  }
  cached = { at: Date.now(), geo }
  return geo
}

/** Can a Polymarket connection on this server trade from the glasses? With the reason when not. */
export async function tradingAvailability(): Promise<{ allowed: boolean; reason?: string }> {
  if (!builderCredentials()) {
    return { allowed: false, reason: 'Trading from the glasses isn’t set up on this server yet' }
  }
  const geo = await serverRegion()
  if (!geo) return { allowed: false, reason: 'Couldn’t confirm Polymarket accepts orders from this server' }
  if (geo.blocked) {
    return {
      allowed: false,
      reason: `Polymarket doesn’t accept orders from this server’s region (${geo.country ?? '?'})`,
    }
  }
  return { allowed: true }
}
