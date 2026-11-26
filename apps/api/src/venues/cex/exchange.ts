import type { Mode } from '@soba/core'
import { type Exchange, pro } from 'ccxt'

/**
 * One place that knows how to build a CCXT client for each exchange, in Live or
 * Test. Test means the exchange's own demo environment:
 *  - Binance: Demo Trading (demo-fapi.binance.com), `enableDemoTrading(true)`
 *  - Bybit:   Demo Trading (api-demo.bybit.com),    `enableDemoTrading(true)`
 *  - OKX:     Demo Trading (x-simulated-trading: 1), `setSandboxMode(true)`
 *  - Coinbase has no usable test environment, so it is Live only.
 * Perps clients load USDT-margined perpetuals only; spot clients (swaps, spot
 * buys and sells, deposits) load spot markets only, so each list stays small.
 */

export type CexVenue = 'binance' | 'bybit' | 'okx' | 'coinbase'
const CEX_VENUES: readonly CexVenue[] = ['binance', 'bybit', 'okx', 'coinbase']

export function isCexVenue(venue: string): venue is CexVenue {
  return (CEX_VENUES as readonly string[]).includes(venue)
}

export interface CexCredentials {
  apiKey: string
  secret: string
  /** OKX only. */
  passphrase?: string
}

/**
 * OKX runs separate sites (and API hosts) for regions: okx.com, the EEA site
 * and the US site. A key only works on the host of the site it was made on.
 */
export type OkxRegion = 'global' | 'eea' | 'us'
export const OKX_REGIONS: readonly OkxRegion[] = ['global', 'eea', 'us']

/** Venue-specific facts learned when the key was checked (stored in connection meta). */
export interface CexAccountFacts {
  keyExpiresAt?: number
  lastPrivateUseAt?: number
  /** OKX long/short mode or Binance dual-side: positions carry a side of their own. */
  hedgeMode?: boolean
  /** Coinbase: the portfolio the key belongs to. */
  portfolioUuid?: string
  /** OKX: which regional site the key belongs to. */
  okxRegion?: OkxRegion
  /** The key may trade spot (swaps and spot buys). */
  spot?: boolean
  /** The key may move money between the user's own wallets on the exchange (spot ↔ futures, Earn). */
  transfer?: boolean
}

/** Which markets a client loads: perpetuals (the default) or spot. */
export type CexMarkets = 'perps' | 'spot'

const BASE = { enableRateLimit: true, timeout: 12_000 } as const

/** Markets change rarely; reload them twice a day. */
const MARKETS_TTL_MS = 12 * 60 * 60 * 1000

function construct(
  venue: CexVenue,
  mode: Mode,
  creds?: CexCredentials,
  region: OkxRegion = 'global',
  kind: CexMarkets = 'perps',
): Exchange {
  const spot = kind === 'spot'
  const auth = creds ? { apiKey: creds.apiKey, secret: creds.secret, password: creds.passphrase } : {}
  let exchange: Exchange
  switch (venue) {
    case 'binance':
      exchange = spot
        ? new pro.binance({
            ...BASE,
            ...auth,
            options: { defaultType: 'spot', fetchMarkets: { types: ['spot'] } },
          })
        : new pro.binanceusdm({ ...BASE, ...auth })
      if (mode === 'test') exchange.enableDemoTrading(true)
      break
    case 'bybit':
      exchange = new pro.bybit({
        ...BASE,
        ...auth,
        options: {
          defaultType: spot ? 'spot' : 'swap',
          defaultSubType: 'linear',
          defaultSettle: 'USDT',
          fetchMarkets: { types: [spot ? 'spot' : 'linear'] },
          // Every Bybit account is a Unified Trading Account now. Saying so up
          // front skips a probe that needs transfer permission our keys don't have.
          enableUnifiedAccount: true,
          enableUnifiedMargin: false,
        },
      })
      if (mode === 'test') exchange.enableDemoTrading(true)
      break
    case 'okx': {
      const Okx = region === 'eea' ? pro.myokx : region === 'us' ? pro.okxus : pro.okx
      exchange = new Okx({
        ...BASE,
        ...auth,
        options: { defaultType: spot ? 'spot' : 'swap', fetchMarkets: { types: [spot ? 'spot' : 'swap'] } },
      })
      if (mode === 'test') exchange.setSandboxMode(true)
      break
    }
    case 'coinbase':
      exchange = new pro.coinbase({ ...BASE, ...auth })
      break
  }
  return exchange
}

/** Public (keyless) clients, one per venue and mode, that own the shared market list. */
const publicClients = new Map<
  string,
  { exchange: Exchange; loadedAt: number; loading: Promise<void> | null }
>()

export function publicClient(venue: CexVenue, mode: Mode, kind: CexMarkets = 'perps'): Exchange {
  const key = `${venue}:${mode}:${kind}`
  let entry = publicClients.get(key)
  if (!entry) {
    entry = { exchange: construct(venue, mode, undefined, 'global', kind), loadedAt: 0, loading: null }
    publicClients.set(key, entry)
  }
  return entry.exchange
}

async function sharedMarkets(venue: CexVenue, mode: Mode, kind: CexMarkets = 'perps'): Promise<Exchange> {
  const exchange = publicClient(venue, mode, kind)
  const entry = publicClients.get(`${venue}:${mode}:${kind}`)!
  if (Date.now() - entry.loadedAt < MARKETS_TTL_MS) return exchange
  if (!entry.loading) {
    entry.loading = exchange
      .loadMarkets(entry.loadedAt > 0)
      .then(() => {
        entry.loadedAt = Date.now()
      })
      .finally(() => {
        entry.loading = null
      })
  }
  await entry.loading
  return exchange
}

/**
 * Load every exchange's market list in the background at boot, so the first
 * user to open their glasses doesn't wait seconds for it.
 */
export function warmMarkets(): void {
  for (const venue of ['binance', 'bybit', 'okx'] as const) {
    for (const mode of ['live', 'test'] as const) {
      sharedMarkets(venue, mode).catch((error) =>
        console.warn(`[markets] ${venue}/${mode}: ${String(error).slice(0, 120)}`),
      )
    }
  }
}

/**
 * A signed client for one user's key. Markets come from the shared public
 * client (public data is the same on every OKX regional host), so a new
 * connection costs no extra market download.
 */
export async function userClient(
  venue: CexVenue,
  mode: Mode,
  creds: CexCredentials,
  region?: OkxRegion,
  kind: CexMarkets = 'perps',
): Promise<Exchange> {
  const exchange = construct(venue, mode, creds, region, kind)
  if (venue !== 'coinbase') {
    const shared = await sharedMarkets(venue, mode, kind)
    exchange.setMarkets(shared.markets, shared.currencies)
  }
  return exchange
}

export function parseCredentials(raw: string): CexCredentials {
  const value = JSON.parse(raw) as Partial<CexCredentials>
  if (!value.apiKey || !value.secret) throw new Error('Stored exchange key is incomplete')
  return { apiKey: value.apiKey, secret: value.secret, passphrase: value.passphrase }
}

/** Show a key as "…f3a9" so people can tell keys apart without exposing them. */
export function maskKey(apiKey: string): string {
  const tail = apiKey.replace(/\s+/g, '').slice(-4)
  return `key …${tail}`
}
