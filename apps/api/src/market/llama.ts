import type { AssetQuote } from '@soba/core'
import { z } from 'zod'
import { USER_AGENT } from '../net/user-agent'

/**
 * Prices and 24-hour changes for the coins people hold, from DefiLlama's free
 * coins API (no key; answers are CDN-cached for about two minutes). Used where
 * a venue has no market of its own for the coin: a wallet's TON or BNB, the
 * Portfolio page's top and worst movers.
 */

const LLAMA = 'https://coins.llama.fi'
const TIMEOUT_MS = 8_000
const TTL_MS = 2 * 60_000

/**
 * Sōba's coin symbols → CoinGecko ids, as DefiLlama keys them. Only coins
 * Sōba's venues and wallets hold; an unknown symbol simply gets no quote.
 */
const COINGECKO_ID: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  HYPE: 'hyperliquid',
  TON: 'the-open-network',
  BNB: 'binancecoin',
  POL: 'polygon-ecosystem-token',
  MATIC: 'polygon-ecosystem-token',
  ARB: 'arbitrum',
  OP: 'optimism',
  AVAX: 'avalanche-2',
  DOGE: 'dogecoin',
  XRP: 'ripple',
  ADA: 'cardano',
  SUI: 'sui',
  LINK: 'chainlink',
  LTC: 'litecoin',
  TRX: 'tron',
  DOT: 'polkadot',
  NEAR: 'near',
  APT: 'aptos',
  PEPE: 'pepe',
  WLD: 'worldcoin-wld',
  ENA: 'ethena',
  UNI: 'uniswap',
  AAVE: 'aave',
  USDC: 'usd-coin',
  USDT: 'tether',
  DAI: 'dai',
}

const PricesSchema = z.object({ coins: z.record(z.string(), z.object({ price: z.number() })) })
const ChangesSchema = z.object({ coins: z.record(z.string(), z.number()) })

const cache = new Map<string, { at: number; quote: AssetQuote | null }>()

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(`${LLAMA}${path}`, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`DefiLlama answered ${response.status}`)
  return response.json()
}

/** Each known asset's USD price and 24-hour change (a fraction); unknown or unpriced ones are left out. */
export async function assetQuotes(assets: string[]): Promise<Record<string, AssetQuote>> {
  const now = Date.now()
  const wanted = [...new Set(assets.map((a) => a.toUpperCase()))].filter((a) => COINGECKO_ID[a])
  const stale = wanted.filter((a) => (cache.get(a)?.at ?? 0) < now - TTL_MS)
  if (stale.length) {
    const keys = [...new Set(stale.map((a) => `coingecko:${COINGECKO_ID[a]}`))].join(',')
    const [prices, changes] = await Promise.all([
      getJson(`/prices/current/${keys}`).then((b) => PricesSchema.parse(b).coins),
      getJson(`/percentage/${keys}?period=24h`).then((b) => ChangesSchema.parse(b).coins),
    ])
    for (const asset of stale) {
      const key = `coingecko:${COINGECKO_ID[asset]}`
      const price = prices[key]?.price
      const pct = changes[key]
      cache.set(asset, {
        at: now,
        quote: price === undefined ? null : { price, change24h: pct === undefined ? null : pct / 100 },
      })
    }
  }
  return Object.fromEntries(
    wanted.flatMap((a) => {
      const quote = cache.get(a)?.quote
      return quote ? [[a, quote] as const] : []
    }),
  )
}
