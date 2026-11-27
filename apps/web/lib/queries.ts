'use client'

import type {
  BetCategory,
  BetChartRange,
  BetDeposit,
  BetEvent,
  BetPoint,
  BetView,
  CallDto,
  DoKind,
  EarnProduct,
  FundView,
  GlassesSettings,
  HistoryRange,
  Mode,
  PerpMarket,
  Portfolio,
  PortfolioHistory,
  ScorecardDto,
  Shortcut,
  ShortcutRule,
  ShortcutTemplate,
  SpotChartRange,
  SpotPoint,
  TelegramDto,
  TicketView,
  TradeReceipt,
  TradeRequest,
  VenueId,
  WalletTx,
  WatchCandidate,
  WhenKind,
} from '@soba/core'
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  type ActivityDto,
  type AlertPrefsDto,
  ApiError,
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
  const me = useMe(source === 'me')
  const query = useQuery({
    queryKey: keys.portfolio(source),
    queryFn: () => api<Portfolio>('/api/portfolio'),
    staleTime: Infinity,
  })
  const wrongWorld = source === 'me' && me.data && query.data?.mode !== me.data.viewMode
  return wrongWorld ? { ...query, data: undefined } : query
}

export function useHistory(source: Source, range: HistoryRange) {
  const me = useMe(source === 'me')
  // History belongs to a mode: switching Live / Practice must never show the other mode's line.
  const mode: Mode = me.data?.viewMode ?? 'live'
  return useQuery({
    queryKey: keys.history(source, range, mode),
    queryFn: () => api<PortfolioHistory>(`/api/portfolio/history?range=${range}&mode=${mode}`),
    enabled: me.isSuccess,
    staleTime: 60_000,
    // While another range loads, keep the line in place, but only within the same mode.
    placeholderData: (previous, query) => (query?.queryKey[3] === mode ? previous : undefined),
  })
}

export function useConnections(enabled = true) {
  return useQuery({
    queryKey: keys.connections,
    queryFn: () => api<{ connections: ConnectionDto[] }>('/api/connections').then((r) => r.connections),
    enabled,
  })
}

interface ActivityPage {
  activity: ActivityDto[]
  next: string | null
}

/** Activity in the mode being viewed (Live or Practice), a page at a time. */
export function useActivity(kind: ActivityKind = 'all', limit = 30, connectionId?: string, since?: string) {
  const me = useMe()
  const mode = me.data?.viewMode
  return useInfiniteQuery<ActivityPage, Error, InfiniteData<ActivityPage>, readonly unknown[], string | null>(
    {
      queryKey: [...keys.activity(kind), mode, limit, connectionId ?? null, since ?? null],
      initialPageParam: null,
      enabled: Boolean(mode),
      queryFn: ({ pageParam }) => {
        const params = new URLSearchParams({ limit: String(limit) })
        if (kind !== 'all') params.set('kind', kind)
        if (mode) params.set('mode', mode)
        if (connectionId) params.set('connectionId', connectionId)
        if (since) params.set('since', since)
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
export function useWatchlist(enabled = true) {
  return useQuery({
    queryKey: keys.watchlist,
    queryFn: () => api<WatchlistDto>('/api/watchlist'),
    refetchInterval: WATCHLIST_REFRESH_MS,
    enabled,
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

// ── Shortcuts ──────────────────────────────────────────────────────────

export interface ShortcutsDto {
  items: Shortcut[]
  templates: ShortcutTemplate[]
  doFor: Record<WhenKind, DoKind[]>
  max: number
}

/** The user's shortcuts, the templates and what each condition can do. */
export function useShortcuts() {
  return useQuery({ queryKey: keys.shortcuts, queryFn: () => api<ShortcutsDto>('/api/shortcuts') })
}

/** Make one (from the editor or a template). */
export function useCreateShortcut() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { rule: ShortcutRule; source: 'template' | 'website' }) =>
      api<{ shortcut: Shortcut }>('/api/shortcuts', { method: 'POST', json: body }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.shortcuts }),
  })
}

/** Switch on or off (shown at once), or replace the rule. */
export function useUpdateShortcut() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; on?: boolean; rule?: ShortcutRule }) =>
      api<{ shortcut: Shortcut }>(`/api/shortcuts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        json: patch,
      }),
    onMutate: ({ id, on }) => {
      if (on === undefined) return
      client.setQueryData<ShortcutsDto>(keys.shortcuts, (dto) =>
        dto ? { ...dto, items: dto.items.map((s) => (s.id === id ? { ...s, on } : s)) } : dto,
      )
    },
    onSettled: () => client.invalidateQueries({ queryKey: keys.shortcuts }),
  })
}

export function useDeleteShortcut() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true }>(`/api/shortcuts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.shortcuts }),
  })
}

/** "Test on glasses": where the test landed (the lens, or Telegram when no glasses are on). */
export function useTestShortcut() {
  return useMutation({
    mutationFn: (id: string) =>
      api<{ where: 'lens' | 'telegram' }>(`/api/shortcuts/${encodeURIComponent(id)}/test`, {
        method: 'POST',
      }),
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

/** Mute or unmute a channel's calls: still read and scored, shown nowhere while muted. */
export function useMuteCaller() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, muted }: { id: string; muted: boolean }) =>
      api(`/api/calls/channels/${encodeURIComponent(id)}/mute`, { method: 'POST', json: { muted } }),
    onSettled: () => client.invalidateQueries({ queryKey: keys.calls }),
  })
}

export function useFollowChannel() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      api(`/api/calls/channels/${encodeURIComponent(id)}/follow`, { method: 'POST' }),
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

// ── Ask Sōba and trading ────────────────────────────────────────────────

/** What "how do I…" was about (the server's fixed help words). */
export type AskHelpTopic =
  | 'connect'
  | 'glasses'
  | 'telegram'
  | 'add_money'
  | 'shortcuts'
  | 'calls'
  | 'practice'
  | 'voice'

/** What Ask Sōba says back: an answer, a reason it can't, or a trade waiting for its confirm. */
export type AskReply =
  /** topic: what it's about, for a follow-up button (Add money on that app, the help's own page). */
  | {
      kind: 'answer'
      lines: string[]
      topic?: 'today' | 'money' | 'help' | 'pause'
      connectionId?: string
      help?: AskHelpTopic
    }
  | { kind: 'refuse'; lines: string[] }
  | { kind: 'ticket'; ticket: TicketView }

/** Ask in words: the same reader as the glasses' voice. */
export function useAsk() {
  return useMutation({
    mutationFn: (text: string) =>
      api<{ reply: AskReply }>('/api/ask', {
        method: 'POST',
        json: { text },
      }).then((r) => r.reply),
  })
}

/**
 * Which coins each of your trading apps lists, in the world you're viewing.
 * `coins: null` is Hyperliquid (every coin Markets shows) or not known yet.
 */
export function useListings() {
  const mode = useMe().data?.viewMode ?? 'live'
  return useQuery({
    queryKey: keys.listings(mode),
    queryFn: () =>
      api<{ apps: { connectionId: string; venue: VenueId; coins: string[] | null }[] }>(
        '/api/portfolio/listings',
      ).then((r) => r.apps),
    staleTime: 10 * 60_000,
  })
}

/** Every Hyperliquid perp on a network (Live = mainnet, Practice = Testnet), busiest first. Public. */
export function usePerps(mode: Mode) {
  return useQuery({
    queryKey: keys.perps(mode),
    queryFn: () =>
      api<{ mode: Mode; markets: PerpMarket[] }>(`/api/market/perps?mode=${mode}`).then((r) => r.markets),
    staleTime: 15_000,
    refetchInterval: 30_000,
  })
}

/** A spot coin's price on one login (its own book: Testnet reads Testnet), for the swap card. */
export function useSpotPrice(connectionId: string | null, coin: string | null, network?: string | null) {
  return useQuery({
    queryKey: keys.spotPrice(connectionId ?? '', coin ?? '', network ?? ''),
    queryFn: () =>
      api<{ price: number }>(
        `/api/trade/spot-price?connectionId=${encodeURIComponent(connectionId ?? '')}&coin=${encodeURIComponent(coin ?? '')}${network ? `&network=${encodeURIComponent(network)}` : ''}`,
      ).then((r) => r.price),
    enabled: Boolean(connectionId && coin),
    staleTime: 10_000,
    refetchInterval: 15_000,
    retry: 1,
  })
}

/** A spot coin's closes over a range on one login, from the venue's own spot book (oldest first). */
export function useSpotChart(connectionId: string | null, coin: string | null, range: SpotChartRange) {
  return useQuery({
    queryKey: keys.spotChart(connectionId ?? '', coin ?? '', range),
    queryFn: () =>
      api<{ points: SpotPoint[] }>(
        `/api/trade/spot-chart?connectionId=${encodeURIComponent(connectionId ?? '')}&coin=${encodeURIComponent(coin ?? '')}&range=${range}`,
      ).then((r) => r.points),
    enabled: Boolean(connectionId && coin),
    staleTime: 60_000,
    refetchInterval: 60_000,
    // Keep the old line while another range loads for the same coin; a new coin starts clean.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === connectionId && previousQuery?.queryKey[2] === coin
        ? previous
        : undefined,
    retry: 1,
  })
}

export interface DepositAddressDto {
  address: string
  tag?: string
  network?: string
}

/** The exchange's own deposit address for this account (read with the key; nothing moves). */
export function useDepositAddress(connectionId: string, coin: string, network: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.deposit(connectionId, coin, network),
    queryFn: () =>
      api<DepositAddressDto>(
        `/api/connections/${encodeURIComponent(connectionId)}/deposit?coin=${coin}&network=${network}`,
      ),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  })
}

/** Check a trade and get its read-back; nothing runs until it is confirmed. */
export function usePrepareTrade() {
  return useMutation({
    mutationFn: async (
      request: TradeRequest,
    ): Promise<{ ticket: TicketView } | { receipt: TradeReceipt }> => {
      try {
        return {
          ticket: (await api<{ ticket: TicketView }>('/api/trade/prepare', { method: 'POST', json: request }))
            .ticket,
        }
      } catch (err) {
        // A refusal comes back as a receipt (422): show it like any other answer.
        if (err instanceof ApiError && err.status === 422 && err.body?.receipt)
          return { receipt: err.body.receipt as TradeReceipt }
        throw err
      }
    },
  })
}

/**
 * One money send's Activity row, read while it is Unknown (`41-money-flow.md`):
 * every 2 s, and at once when the live stream says Activity changed (it sits
 * under the `activity` key), until the account settles it.
 */
export function useMoneyRow(record: string | undefined, watching: boolean) {
  return useQuery({
    queryKey: ['activity', 'row', record ?? null],
    queryFn: () => api<{ activity: ActivityDto }>(`/api/activity/${record}`).then((r) => r.activity),
    enabled: Boolean(record) && watching,
    refetchInterval: watching ? 2_000 : false,
  })
}

/** Run a held ticket once. Activity and the portfolio refresh after. */
export function useConfirmTicket() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: string): Promise<TradeReceipt> => {
      try {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
        return (
          await api<{ receipt: TradeReceipt }>(`/api/trade/${id}/confirm`, {
            method: 'POST',
            headers: { 'x-time-zone': timeZone },
          })
        ).receipt
      } catch (err) {
        if (err instanceof ApiError && err.status === 422 && err.body?.receipt)
          return err.body.receipt as TradeReceipt
        throw err
      }
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['activity'] })
      void client.invalidateQueries({ queryKey: keys.watchlist })
    },
  })
}

// ── Bets (Polymarket, plan R4-4): public reads, shared by every visitor ──

/** Open events for a view, a category and a search (the server caches each for 30 s). */
export function useBets(view: BetView, category: BetCategory | null, q: string) {
  return useQuery({
    queryKey: keys.bets(view, category, q),
    queryFn: () => {
      const params = new URLSearchParams({ view })
      if (category) params.set('category', category)
      if (q) params.set('q', q)
      return api<{ events: BetEvent[] }>(`/api/market/bets?${params}`).then((r) => r.events)
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    placeholderData: (previous) => previous,
  })
}

/** One event with every open market; its odds refresh every 10 s while the page is open. */
export function useBetEvent(slug: string) {
  return useQuery({
    queryKey: keys.betEvent(slug),
    queryFn: () =>
      api<{ event: BetEvent }>(`/api/market/bets/event/${encodeURIComponent(slug)}`).then((r) => r.event),
    staleTime: 5_000,
    refetchInterval: 10_000,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  })
}

/** Several outcomes' price lines over one range (a many-outcome event draws a few at once). */
export function useBetHistories(tokenIds: string[], range: BetChartRange) {
  return useQueries({
    queries: tokenIds.map((tokenId) => ({
      queryKey: keys.betHistory(tokenId, range),
      queryFn: () =>
        api<{ points: BetPoint[] }>(
          `/api/market/bets/history?token=${encodeURIComponent(tokenId)}&range=${range}`,
        ).then((r) => r.points),
      staleTime: 60_000,
    })),
  })
}

/**
 * Add money on one app (`36-money-readiness.md` §6): where its money is now and
 * the ways to get more there. While a deposit address is on screen it reads
 * again every 15 s, so an arrival shows in place.
 */
export function useFundView(connectionId: string, enabled: boolean, watching = false) {
  return useQuery({
    queryKey: keys.fund(connectionId),
    queryFn: () => api<FundView>(`/api/connections/${encodeURIComponent(connectionId)}/fund`),
    enabled,
    staleTime: 10_000,
    refetchInterval: watching ? 15_000 : false,
  })
}

/** A deposit address is on screen: the server watches for the money and says when it lands. */
export function useWatchArrival() {
  return useMutation({
    mutationFn: (connectionId: string) =>
      api<{ ok: true }>(`/api/connections/${encodeURIComponent(connectionId)}/fund/watch`, {
        method: 'POST',
      }),
  })
}

/** Where to send money for a Polymarket wallet (its own Bridge addresses; they never change). */
export function useBetDeposit(connectionId: string | null) {
  return useQuery({
    queryKey: keys.betDeposit(connectionId ?? ''),
    queryFn: () =>
      api<BetDeposit>(`/api/connections/${encodeURIComponent(connectionId ?? '')}/polymarket/deposit`),
    enabled: Boolean(connectionId),
    staleTime: Infinity,
    retry: false,
  })
}

/** Your wallets' on-chain transactions in the mode you're viewing (cached on the server per wallet). */
export function useWalletTxs(enabled = true) {
  const mode = useMe().data?.viewMode
  return useQuery({
    queryKey: keys.walletTxs(mode),
    queryFn: () => api<{ txs: WalletTx[] }>(`/api/activity/wallets?mode=${mode}`).then((r) => r.txs),
    enabled: enabled && Boolean(mode),
    staleTime: 60_000,
  })
}

/** What your apps can earn on, and what they're earning now (plan R4-6), in the mode you're viewing. */
export function useEarn() {
  const mode = useMe().data?.viewMode
  return useQuery({
    queryKey: keys.earn(mode),
    queryFn: () => api<{ products: EarnProduct[] }>(`/api/earn?mode=${mode}`).then((r) => r.products),
    enabled: Boolean(mode),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}
