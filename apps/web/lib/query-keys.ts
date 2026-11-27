import type { BetCategory, BetChartRange, BetView, HistoryRange, Mode, SpotChartRange } from '@soba/core'

/**
 * Query keys, shared by client hooks, the live socket and server prefetching
 * (so this module must not be a client module).
 */

export type Source = 'me'
export type ActivityKind = 'all' | 'orders' | 'bets' | 'swaps' | 'alerts' | 'connections' | 'shortcuts'

export const keys = {
  me: ['me'] as const,
  config: ['config'] as const,
  contacts: ['contacts'] as const,
  portfolio: (source: Source) => ['portfolio', source] as const,
  history: (source: Source, range: HistoryRange, mode: Mode = 'live') =>
    ['history', source, range, mode] as const,
  connections: ['connections'] as const,
  activity: (kind: ActivityKind) => ['activity', kind] as const,
  glasses: ['glasses'] as const,
  wallets: ['wallets'] as const,
  watchlist: ['watchlist'] as const,
  watchSearch: (q: string) => ['watchlist', 'search', q] as const,
  alertPrefs: ['alert-prefs'] as const,
  shortcuts: ['shortcuts'] as const,
  telegram: ['telegram'] as const,
  calls: ['calls'] as const,
  perps: (mode: Mode) => ['perps', mode] as const,
  listings: (mode: Mode) => ['listings', mode] as const,
  spotPrice: (connectionId: string, coin: string, network = '') =>
    ['spot-price', connectionId, coin, network] as const,
  spotChart: (connectionId: string, coin: string, range: SpotChartRange) =>
    ['spot-chart', connectionId, coin, range] as const,
  deposit: (connectionId: string, coin: string, network: string) =>
    ['deposit', connectionId, coin, network] as const,
  bets: (view: BetView, category: BetCategory | null, q: string) =>
    ['bets', view, category ?? '', q] as const,
  betEvent: (slug: string) => ['bet-event', slug] as const,
  betHistory: (tokenId: string, range: BetChartRange) => ['bet-history', tokenId, range] as const,
  betDeposit: (connectionId: string) => ['bet-deposit', connectionId] as const,
  /** Add money on one app: where its money is and the ways to get more there (`36-`). */
  fund: (connectionId: string) => ['fund', connectionId] as const,
  walletTxs: (mode: Mode | undefined) => ['wallet-txs', mode ?? ''] as const,
  earn: (mode: Mode | undefined) => ['earn', mode ?? ''] as const,
}
