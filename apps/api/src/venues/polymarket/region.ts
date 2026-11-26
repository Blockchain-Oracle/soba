import { z } from 'zod'
import { USER_AGENT } from '../../net/user-agent'
import { builderCredentials } from './trading'

const GEOBLOCK_URL = 'https://polymarket.com/api/geoblock'
const CACHE_MS = 60 * 60 * 1000
const GeoSchema = z.object({
  blocked: z.boolean(),
  country: z.string().optional(),
  region: z.string().optional(),
})
type Geo = z.infer<typeof GeoSchema>
export type TradingAvailability = {
  allowed: boolean
  state: 'allowed' | 'region-blocked' | 'unverified' | 'unconfigured'
  reason?: string
}
let cached: { at: number; geo: Geo | null } | null = null
let reading: Promise<void> | null = null
const fresh = () => cached && Date.now() - cached.at < (cached.geo ? CACHE_MS : 60_000)

/** Only a fresh positive provider response permits server-signed orders. */
export function currentTradingAvailability(): TradingAvailability {
  if (!builderCredentials())
    return { allowed: false, state: 'unconfigured', reason: 'Polymarket trading is unavailable' }
  if (!fresh()) {
    void tradingAvailability()
    return { allowed: false, state: 'unverified', reason: 'Checking Polymarket availability' }
  }
  if (!cached?.geo) return { allowed: false, state: 'unverified', reason: 'Checking Polymarket availability' }
  return cached.geo.blocked
    ? { allowed: false, state: 'region-blocked', reason: 'Polymarket is unavailable here' }
    : { allowed: true, state: 'allowed' }
}

export async function tradingAvailability(): Promise<TradingAvailability> {
  if (!builderCredentials())
    return { allowed: false, state: 'unconfigured', reason: 'Polymarket trading is unavailable' }
  if (!fresh()) {
    reading ??= (async () => {
      let geo: Geo | null = null
      try {
        const response = await fetch(GEOBLOCK_URL, {
          headers: { 'user-agent': USER_AGENT },
          signal: AbortSignal.timeout(8_000),
        })
        if (response.ok) geo = GeoSchema.safeParse(await response.json()).data ?? null
      } catch {
        /* Unknown is not a geographic block, and never permission to trade. */
      }
      cached = { at: Date.now(), geo }
    })().finally(() => {
      reading = null
    })
    await reading
  }
  return currentTradingAvailability()
}
