import type { Exchange } from 'ccxt'
import { type CexCredentials, userClient } from '../cex/exchange'
import { spotCoinsOf, spotHistoryCex, spotPrice, swapCex } from '../cex/spot'
import type { AccountSnapshot, Holding, VenueWatch } from '../types'

/** Coinbase has no balance stream; the portfolio total moves with prices, so poll it. */
const POLL_MS = 30_000
/** Dust isn't worth a line on the lens. */
const MIN_HOLDING_USD = 1
/** Coinbase cash: US dollars, or USDC (its USDC books are aliases of the USD ones). */
const CASH = ['USD', 'USDC'] as const

interface PortfolioBreakdown {
  breakdown?: {
    portfolio_balances?: { total_balance?: { value?: string } }
    spot_positions?: {
      asset?: string
      total_balance_crypto?: number | string
      total_balance_fiat?: number | string
    }[]
  }
}

type CoinbaseRaw = Exchange & {
  v3PrivateGetBrokerageKeyPermissions: () => Promise<{ portfolio_uuid?: string }>
  v3PrivateGetBrokeragePortfoliosPortfolioUuid: (p: { portfolio_uuid: string }) => Promise<PortfolioBreakdown>
}

/**
 * The cash a buy spends and a sell returns: whichever of USD and USDC the
 * account holds more of (USD when it holds neither).
 */
export function coinbaseQuote(holdings: Holding[]): (typeof CASH)[number] {
  const held = (asset: string) => holdings.find((h) => h.asset === asset)?.valueUsd ?? 0
  return held('USDC') > held('USD') ? 'USDC' : 'USD'
}

/**
 * Coinbase (Advanced Trade): the portfolio's total and its holdings,
 * refreshed every 30 seconds. With a key that may trade (`spot`), Sōba also
 * buys and sells spot coins for cash, each one confirmed first. Keys that can
 * transfer are refused when connecting, so nothing ever leaves the account.
 */
export function watchCoinbase(
  conn: { id: string; portfolioUuid?: string; spot?: boolean },
  creds: CexCredentials,
  onSnapshot: (snapshot: AccountSnapshot) => void,
  onError: (message: string) => void,
): VenueWatch {
  let exchange: CoinbaseRaw | null = null
  let portfolioUuid = conn.portfolioUuid
  let stopped = false
  let holdings: Holding[] = []
  let quote: (typeof CASH)[number] = 'USD'
  // Spot markets, loaded once a key that may trade is connected.
  let marketsReady = false

  const poll = async () => {
    if (!exchange || stopped) return
    try {
      if (!portfolioUuid)
        portfolioUuid = (await exchange.v3PrivateGetBrokerageKeyPermissions()).portfolio_uuid
      if (!portfolioUuid) throw new Error('This key has no portfolio')
      const res = await exchange.v3PrivateGetBrokeragePortfoliosPortfolioUuid({
        portfolio_uuid: portfolioUuid,
      })
      const total = Number(res.breakdown?.portfolio_balances?.total_balance?.value)
      holdings = (res.breakdown?.spot_positions ?? [])
        .map((p) => ({
          asset: p.asset ?? '?',
          amount: Number(p.total_balance_crypto ?? 0),
          valueUsd: Number(p.total_balance_fiat ?? 0),
        }))
        .filter((h) => Number.isFinite(h.valueUsd) && h.valueUsd >= MIN_HOLDING_USD)
        .sort((a, b) => b.valueUsd - a.valueUsd)
      quote = coinbaseQuote(holdings)
      onSnapshot({
        connectionId: conn.id,
        venue: 'coinbase',
        mode: 'live',
        accountValueUsd: Number.isFinite(total) ? total : null,
        positions: [],
        holdings,
        asOf: Date.now(),
      })
    } catch (error) {
      onError(String(error instanceof Error ? error.message : error).slice(0, 120))
    }
  }

  void (async () => {
    try {
      exchange = (await userClient('coinbase', 'live', creds)) as CoinbaseRaw
      await poll()
      if (conn.spot && !stopped) {
        try {
          await exchange.loadMarkets()
          marketsReady = true
        } catch (error) {
          console.warn(`[coinbase] no spot markets (${String(error).slice(0, 120)})`)
        }
      }
    } catch (error) {
      onError(String(error).slice(0, 120))
    }
  })()
  const timer = setInterval(() => void poll(), POLL_MS)

  const watch: VenueWatch = {
    stop: () => {
      stopped = true
      clearInterval(timer)
      void exchange?.close()
    },
    refresh: poll,
  }
  if (!conn.spot) return watch
  // A literal, not Object.assign: assign would read the quoteCoin getter once and freeze it.
  return {
    ...watch,
    swap: async (order: Parameters<NonNullable<VenueWatch['swap']>>[0]) => {
      if (!exchange || !marketsReady)
        return { ok: false, headline: 'Spot isn’t ready yet', detail: 'Try again in a moment' }
      const result = await swapCex({ venue: 'coinbase', exchange, order, quote })
      if (result.ok) await poll()
      return result
    },
    swapCoins: () => (exchange && marketsReady ? spotCoinsOf(exchange, quote) : undefined),
    // Read on every use: the cash held decides it.
    get quoteCoin() {
      return quote
    },
    spotPrice: async (coin: string) => (exchange && marketsReady ? spotPrice(exchange, coin, quote) : null),
    spotHistory: async (coin: string, range: Parameters<NonNullable<VenueWatch['spotHistory']>>[1]) =>
      exchange && marketsReady ? spotHistoryCex(exchange, coin, range, quote) : [],
  }
}
