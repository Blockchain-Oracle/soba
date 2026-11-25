import type { HistoryRange, Mode } from '@soba/core'

/**
 * Query keys, shared by client hooks, the live socket and server prefetching
 * (so this module must not be a client module).
 */

export type Source = 'me' | 'demo'
export type ActivityKind = 'all' | 'orders' | 'alerts' | 'connections'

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
  telegram: ['telegram'] as const,
  calls: ['calls'] as const,
}
