import type { Exchange } from 'ccxt'
import { type CexCredentials, userClient } from '../cex/exchange'
import type { AccountSnapshot, Holding, VenueWatch } from '../types'

/** Coinbase has no balance stream; the portfolio total moves with prices, so poll it. */
const POLL_MS = 30_000
/** Dust isn't worth a line on the lens. */
const MIN_HOLDING_USD = 1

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
 * Coinbase (Advanced Trade) is connected read-only with a View key: the
 * portfolio's total and its largest holdings, refreshed every 30 seconds.
 */
export function watchCoinbase(
  conn: { id: string; portfolioUuid?: string },
  creds: CexCredentials,
  onSnapshot: (snapshot: AccountSnapshot) => void,
  onError: (message: string) => void,
): VenueWatch {
  let exchange: CoinbaseRaw | null = null
  let portfolioUuid = conn.portfolioUuid
  let stopped = false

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
      const holdings: Holding[] = (res.breakdown?.spot_positions ?? [])
        .map((p) => ({
          asset: p.asset ?? '?',
          amount: Number(p.total_balance_crypto ?? 0),
          valueUsd: Number(p.total_balance_fiat ?? 0),
        }))
        .filter((h) => Number.isFinite(h.valueUsd) && h.valueUsd >= MIN_HOLDING_USD)
        .sort((a, b) => b.valueUsd - a.valueUsd)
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
    } catch (error) {
      onError(String(error).slice(0, 120))
    }
  })()
  const timer = setInterval(() => void poll(), POLL_MS)

  return {
    stop: () => {
      stopped = true
      clearInterval(timer)
      void exchange?.close()
    },
    refresh: poll,
  }
}
