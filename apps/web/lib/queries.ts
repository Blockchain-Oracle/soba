'use client'

import type {
  CallDto,
  GlassesSettings,
  HistoryRange,
  Mode,
  Portfolio,
  PortfolioHistory,
  ScorecardDto,
  TelegramDto,
  WatchCandidate,
} from '@soba/core'
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  type ActivityDto,
  type AlertPrefsDto,
  api,
  type ConfigDto,
  type ConnectionDto,
  type ContactDto,
  type ContactNetworkDto,
  type GlassesDto,
  type MeDto,
  type WalletDto,
  type WatchlistDto,
} from './api'
import { type ActivityKind, keys, type Source } from './query-keys'

/**
 * One hook per server resource. Query keys are shared, so the live socket can
 * write a fresh portfolio straight into the cache and every screen updates.
 */

export { type ActivityKind, keys, type Source } from './query-keys'

/** The signed-in user's settings. `enabled: false` for pages without an account (the demo). */
export function useMe(enabled = true) {
  return useQuery({ queryKey: keys.me, queryFn: () => api<MeDto>('/api/me'), enabled })
}

export function useConfig() {
  return useQuery({
    queryKey: keys.config,
    queryFn: () => api<ConfigDto>('/api/config'),
    staleTime: Infinity,
  })
}

/** Switch Live / Practice: the portfolio and history refill for the new mode. */
export function useSetMode() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (mode: Mode) => api<{ viewMode: Mode }>('/api/me/mode', { method: 'PUT', json: { mode } }),
    onMutate: (mode) => client.setQueryData<MeDto>(keys.me, (me) => (me ? { ...me, viewMode: mode } : me)),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: keys.me })
      void client.invalidateQueries({ queryKey: ['portfolio', 'me'] })
      void client.invalidateQueries({ queryKey: ['history', 'me'] })
    },
  })
}

/** The live socket keeps this current; the request is only the first read (and after reconnects). */
export function usePortfolio(source: Source) {
  return useQuery({
    queryKey: keys.portfolio(source),
    queryFn: () => api<Portfolio>(source === 'demo' ? '/api/demo/portfolio' : '/api/portfolio'),
    staleTime: Infinity,
  })
}

export function useHistory(source: Source, range: HistoryRange) {
  const me = useMe(source === 'me')
  // History belongs to a mode: switching Live / Practice must never show the other mode's line.
  const mode: Mode = source === 'demo' ? 'live' : (me.data?.viewMode ?? 'live')
  return useQuery({
    queryKey: keys.history(source, range, mode),
    queryFn: () =>
      api<PortfolioHistory>(
        `${source === 'demo' ? '/api/demo/history' : '/api/portfolio/history'}?range=${range}`,
      ),
    enabled: source === 'demo' || me.isSuccess,
    staleTime: 60_000,
    // While another range loads, keep the line in place, but only within the same mode.
    placeholderData: (previous, query) => (query?.queryKey[3] === mode ? previous : undefined),
  })
}

export function useConnections() {
  return useQuery({
    queryKey: keys.connections,
    queryFn: () => api<{ connections: ConnectionDto[] }>('/api/connections').then((r) => r.connections),
  })
}

interface ActivityPage {
  activity: ActivityDto[]
  next: string | null
}

/** Activity in the mode being viewed (Live or Practice), a page at a time. */
export function useActivity(kind: ActivityKind = 'all', limit = 30) {
  const me = useMe()
  const mode = me.data?.viewMode
  return useInfiniteQuery<ActivityPage, Error, InfiniteData<ActivityPage>, readonly unknown[], string | null>(
    {
      queryKey: [...keys.activity(kind), mode, limit],
      initialPageParam: null,
      enabled: Boolean(mode),
      queryFn: ({ pageParam }) => {
        const params = new URLSearchParams({ limit: String(limit) })
        if (kind !== 'all') params.set('kind', kind)
        if (mode) params.set('mode', mode)
        if (pageParam) params.set('before', pageParam)
        return api<ActivityPage>(`/api/activity?${params}`)
      },
      getNextPageParam: (last) => last.next,
    },
  )
}

/** Whether the other mode (Live or Practice) has any activity, so an empty page can point there. */
export function useOtherModeHasActivity(kind: ActivityKind, enabled: boolean) {
  const me = useMe()
  const mode = me.data?.viewMode
  const other: Mode | undefined = mode ? (mode === 'live' ? 'test' : 'live') : undefined
  return useQuery({
    queryKey: [...keys.activity(kind), other, 'any'],
    enabled: enabled && Boolean(other),
    queryFn: () => {
      const params = new URLSearchParams({ limit: '1', mode: other ?? 'live' })
      if (kind !== 'all') params.set('kind', kind)
      return api<ActivityPage>(`/api/activity?${params}`).then((r) => r.activity.length > 0)
    },
  })
}

export function useGlassesList() {
  return useQuery({
    queryKey: keys.glasses,
    queryFn: () => api<{ glasses: GlassesDto[] }>('/api/glasses').then((r) => r.glasses),
    refetchInterval: 30_000,
  })
}

export function useContacts() {
  return useQuery({
    queryKey: keys.contacts,
    queryFn: () => api<{ contacts: ContactDto[]; networks: ContactNetworkDto[] }>('/api/contacts'),
  })
}

export function useWallets() {
  return useQuery({
    queryKey: keys.wallets,
    queryFn: () => api<{ wallets: WalletDto[] }>('/api/me/wallets').then((r) => r.wallets),
  })
}

/** How often the watchlist's prices refresh while its page is open. */
const WATCHLIST_REFRESH_MS = 5_000

/** The watchlist with fresh prices (refreshed while the page is open). */
export function useWatchlist() {
  return useQuery({
    queryKey: keys.watchlist,
    queryFn: () => api<WatchlistDto>('/api/watchlist'),
    refetchInterval: WATCHLIST_REFRESH_MS,
  })
}

/** Coins and markets matching the words (empty under two characters). */
export function useWatchSearch(q: string) {
  const query = q.trim()
  return useQuery({
    queryKey: keys.watchSearch(query),
    queryFn: () =>
      api<{ results: WatchCandidate[] }>(`/api/watchlist/search?q=${encodeURIComponent(query)}`).then(
        (r) => r.results,
      ),
    enabled: query.length >= 2,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  })
}

/** Any change to the watchlist or its alerts: refetch it. */
function useWatchMutation<T>(fn: (input: T) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => client.invalidateQueries({ queryKey: keys.watchlist, exact: true }),
  })
}

export const useAddWatch = () =>
  useWatchMutation((item: { kind: 'coin'; symbol: string } | { kind: 'market'; tokenId: string }) =>
    api('/api/watchlist', { method: 'POST', json: item }),
  )
export const useRemoveWatch = () =>
  useWatchMutation((id: string) => api(`/api/watchlist/${id}`, { method: 'DELETE' }))
export const useAddPriceAlert = () =>
  useWatchMutation(({ itemId, value }: { itemId: string; value: number }) =>
    api(`/api/watchlist/${itemId}/alerts`, { method: 'POST', json: { value } }),
  )
export const useRemovePriceAlert = () =>
  useWatchMutation((id: string) => api(`/api/watchlist/alerts/${id}`, { method: 'DELETE' }))
export const useRearmPriceAlert = () =>
  useWatchMutation((id: string) => api(`/api/watchlist/alerts/${id}/rearm`, { method: 'POST' }))

/** Alert rules, action sizes and mute. The live socket refetches it when mute changes elsewhere. */
export function useAlertPrefs() {
  return useQuery({ queryKey: keys.alertPrefs, queryFn: () => api<AlertPrefsDto>('/api/me/alerts') })
}

/** Save alert rules or action sizes; the screen shows the change at once. */
export function useSaveGlassesSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (settings: GlassesSettings) =>
      api<AlertPrefsDto>('/api/me/alerts', { method: 'PUT', json: settings }),
    onMutate: (settings) =>
      client.setQueryData<AlertPrefsDto>(keys.alertPrefs, (prefs) =>
        prefs ? { ...prefs, settings } : prefs,
      ),
    onSuccess: (prefs) => client.setQueryData(keys.alertPrefs, prefs),
    onError: () => client.invalidateQueries({ queryKey: keys.alertPrefs }),
  })
}

export function useMute() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (on: boolean) =>
      api<{ mutedUntil: number | null }>('/api/me/alerts/mute', { method: 'PUT', json: { on } }),
    onSuccess: ({ mutedUntil }) =>
      client.setQueryData<AlertPrefsDto>(keys.alertPrefs, (prefs) =>
        prefs ? { ...prefs, mutedUntil } : prefs,
      ),
  })
}

// ── Telegram ───────────────────────────────────────────────────────────

/** While linking, check this often whether the bot has linked the account. */
const TELEGRAM_LINK_POLL_MS = 2_000

export function useTelegram(waitingForLink = false) {
  return useQuery({
    queryKey: keys.telegram,
    queryFn: () => api<TelegramDto>('/api/telegram'),
    refetchInterval: (query) => (waitingForLink && !query.state.data?.linked ? TELEGRAM_LINK_POLL_MS : false),
  })
}

/** A one-time link that opens the bot in Telegram and links this account. */
export function useTelegramLink() {
  return useMutation({
    mutationFn: () => api<{ url: string; expiresAt: number }>('/api/telegram/link', { method: 'POST' }),
  })
}

export function useTelegramSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (patch: {
      consent?: boolean
      receipts?: boolean
      alerts?: boolean
      dailySummary?: boolean
      summaryHour?: number
      timeZone?: string
    }) => api('/api/telegram/settings', { method: 'PUT', json: patch }),
    onMutate: (patch) =>
      client.setQueryData<TelegramDto>(keys.telegram, (t) =>
        t?.linked
          ? {
              ...t,
              linked: {
                ...t.linked,
                ...Object.fromEntries(Object.entries(patch).filter(([k]) => k !== 'consent')),
                ...(patch.consent === undefined ? {} : { consent: patch.consent }),
              },
            }
          : t,
      ),
    onSettled: () => client.invalidateQueries({ queryKey: keys.telegram }),
  })
}

export function useUnlinkTelegram() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api('/api/telegram', { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: keys.telegram }),
  })
}

export function useSendSummary() {
  return useMutation({ mutationFn: () => api('/api/telegram/summary', { method: 'POST' }) })
}

/** How often the calls list refreshes while the page is open (status and outcomes move on their own). */
const CALLS_REFRESH_MS = 15_000

export function useCalls() {
  return useQuery({
    queryKey: keys.calls,
    queryFn: () =>
      api<{
        calls: CallDto[]
        scorecards: ScorecardDto[]
        channels: { id: string; title: string; url: string | null; botAdmin: boolean }[]
      }>('/api/calls'),
    refetchInterval: CALLS_REFRESH_MS,
  })
}

export function useIgnoreCall() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api(`/api/calls/${id}/ignore`, { method: 'POST' }),
    onSettled: () => client.invalidateQueries({ queryKey: keys.calls }),
  })
}

export function useUnfollowChannel() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api(`/api/calls/channels/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: keys.calls }),
  })
}
