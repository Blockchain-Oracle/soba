import { USER_AGENT } from '../net/user-agent'
import { info } from '../venues/hyperliquid/clients'

/**
 * USD prices for wallet coins, read at most once a minute and shared by every
 * wallet. ETH, BNB and POL come from Hyperliquid's mids. TON comes from
 * tonapi's spot rate: Hyperliquid's TON market disagrees with spot venues.
 * Stablecoins count at $1.
 */
const REFRESH_MS = 60_000
const TONAPI_RATES = 'https://tonapi.io/v2/rates?tokens=ton&currencies=usd'
const FROM_HYPERLIQUID = ['ETH', 'BNB', 'POL'] as const
const STABLE = new Set(['USDC', 'USDT', 'USD₮'])

let prices = new Map<string, number>()
let readAt = 0
let reading: Promise<void> | null = null

async function readTon(): Promise<number | null> {
  const response = await fetch(TONAPI_RATES, { headers: { 'user-agent': USER_AGENT } })
  if (!response.ok) return null
  const data = (await response.json()) as { rates?: { TON?: { prices?: { USD?: number } } } }
  const price = data.rates?.TON?.prices?.USD
  return typeof price === 'number' && price > 0 ? price : null
}

async function refresh(): Promise<void> {
  const next = new Map(prices)
  const [mids, ton] = await Promise.all([info.live.allMids().catch(() => null), readTon().catch(() => null)])
  for (const coin of FROM_HYPERLIQUID) {
    const mid = Number(mids?.[coin])
    if (Number.isFinite(mid) && mid > 0) next.set(coin, mid)
  }
  if (ton) next.set('TON', ton)
  prices = next
  readAt = Date.now()
}

/** A coin's USD price, or null when Sōba has none (never a made-up number). */
export async function usdPrice(asset: string): Promise<number | null> {
  if (STABLE.has(asset)) return 1
  if (Date.now() - readAt > REFRESH_MS) {
    reading ??= refresh().finally(() => {
      reading = null
    })
    await reading
  }
  return prices.get(asset) ?? null
}
