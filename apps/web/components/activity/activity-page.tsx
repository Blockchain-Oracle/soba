'use client'

import { formatUsd, modeTagFor, VENUES, type VenueId, WALLET_HISTORY, type WalletTx } from '@soba/core'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  ChevronDown,
  ExternalLink,
  History,
  Search,
  SquareFunction,
  X,
  Zap,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo, useState } from 'react'
import { MODE_NAME, otherMode, ShowModeButton } from '@/components/app/mode-switch'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { Money } from '@/components/kit/money'
import { Badge } from '@/components/ui/badge'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { ResponsiveSheet } from '@/components/ui/responsive-sheet'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, useTabParam } from '@/components/ui/tabs'
import { KIND_LABEL } from '@/lib/activity'
import { type ActivityDto, friendlyError } from '@/lib/api'
import { compactQty, splitSummary } from '@/lib/format'
import {
  type ActivityKind,
  useActivity,
  useMe,
  useOtherModeHasActivity,
  usePortfolio,
  useWalletTxs,
} from '@/lib/queries'
import { appRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { activityAppName } from '@/lib/venues'

/** "All" and Sōba's own kinds, plus on-chain: everything the wallets did, wherever it was done. */
type Filter = ActivityKind | 'chain'

function dayLabel(at: number): string {
  const date = new Date(at)
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((startOf(new Date()) - startOf(date)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

const NOUN: Record<Filter, string> = {
  all: 'activity',
  orders: 'trades',
  bets: 'bets',
  swaps: 'money moves',
  alerts: 'alerts',
  connections: 'settings changes',
  shortcuts: 'shortcut runs',
  chain: 'wallet transactions',
}

const FILTERS: Filter[] = ['all', 'orders', 'bets', 'swaps', 'chain', 'alerts', 'shortcuts', 'connections']
const FILTER_LABEL: Record<Filter, string> = {
  all: 'Everything',
  orders: 'Trades',
  bets: 'Bets',
  swaps: 'Money moves',
  chain: 'On-chain',
  alerts: 'Alerts',
  shortcuts: 'Shortcuts',
  connections: 'Settings',
}

/** The date filter: how far back, in the address as `?since=7d`. */
const SINCE = {
  today: { label: 'Today', days: 0 },
  '7d': { label: 'Past 7 days', days: 7 },
  '30d': { label: 'Past 30 days', days: 30 },
  '90d': { label: 'Past 90 days', days: 90 },
} as const
type Since = keyof typeof SINCE

/** The start of a date filter, in ms: midnight today, or that many days back. */
function sinceStart(since: Since): number {
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return SINCE[since].days === 0 ? midnight : now.getTime() - SINCE[since].days * 86_400_000
}

type Row = { at: number; key: string } & (
  | { type: 'soba'; item: ActivityDto }
  | { type: 'chain'; tx: WalletTx }
)

/** A wallet transaction that Sōba already recorded itself (a send or swap from the glasses). */
function recordedBySoba(tx: WalletTx, items: ActivityDto[]): boolean {
  const hash = tx.hash.toLowerCase()
  return items.some((i) => {
    const ref = typeof i.detail.venueRef === 'string' ? i.detail.venueRef.toLowerCase() : ''
    const url = typeof i.detail.url === 'string' ? i.detail.url.toLowerCase() : ''
    return ref === hash || (url !== '' && url.includes(hash))
  })
}

/**
 * Activity: one list of everything, newest first: Sōba's trades
 * from the glasses and website with each app's receipt, fills from anywhere,
 * alerts and shortcut runs, app changes, and your wallets' own on-chain
 * transactions with their explorer links.
 */
export function ActivityPage() {
  // Filters live in the address (an alert toast opens ?kind=alerts; an app page links ?app=<id>).
  const [filter, setFilter] = useTabParam(FILTERS, 'kind')
  const [app, setApp] = useAppParam()
  const [since, setSince] = useSinceParam()
  // Rounded to the minute, so the query key holds still while the page is open.
  const from = since ? Math.floor(sinceStart(since) / 60_000) * 60_000 : null
  const sobaKind: ActivityKind = filter === 'chain' ? 'all' : filter
  const activity = useActivity(
    sobaKind,
    30,
    app ?? undefined,
    from ? new Date(from).toISOString() : undefined,
  )
  const connections = usePortfolio('me').data?.connections ?? []
  const appVenue = connections.find((c) => c.connectionId === app)?.venue
  const chainWanted =
    (filter === 'all' || filter === 'chain') && (!app || VENUES[appVenue ?? 'hyperliquid'].kind === 'wallet')
  const wallets = useWalletTxs(chainWanted)
  const items = useMemo(() => activity.data?.pages.flatMap((p) => p.activity) ?? [], [activity.data])
  const mode = useMe().data?.viewMode ?? 'live'
  const hasWallet = connections.some((c) => VENUES[c.venue].kind === 'wallet')

  const rows = useMemo(() => {
    const out: Row[] =
      filter === 'chain'
        ? []
        : items.map((item) => ({ type: 'soba', item, at: Date.parse(item.createdAt), key: item.id }))
    if (chainWanted) {
      // While older Sōba pages are still to load, wallet rows stop at the oldest one shown.
      const oldest = filter === 'all' && activity.hasNextPage ? (out.at(-1)?.at ?? 0) : 0
      for (const tx of wallets.data ?? []) {
        if (
          tx.at < oldest ||
          (from && tx.at < from) ||
          recordedBySoba(tx, items) ||
          (app && tx.connectionId !== app)
        )
          continue
        out.push({ type: 'chain', tx, at: tx.at, key: tx.id })
      }
    }
    return out.sort((a, b) => b.at - a.at)
  }, [filter, items, wallets.data, chainWanted, activity.hasNextPage, app, from])

  // Search: a coin, an app, or any word of what happened.
  const [query, setQuery] = useState('')
  const found = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((row) =>
      (row.type === 'soba'
        ? [row.item.summary, coinOf(row.item), row.item.venue ? VENUES[row.item.venue as VenueId].name : '']
        : [row.tx.network, VENUES[row.tx.venue].name, ...row.tx.moves.map((m) => m.asset)]
      )
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [rows, query])

  const loading = filter === 'chain' ? wallets.isPending : activity.isPending
  const empty = !loading && found.length === 0
  const elsewhere = useOtherModeHasActivity(sobaKind, empty && filter !== 'chain' && !query)
  const days = useMemo(() => {
    const byDay = new Map<string, Row[]>()
    for (const row of found) {
      const label = dayLabel(row.at)
      byDay.set(label, [...(byDay.get(label) ?? []), row])
    }
    return [...byDay.entries()].map(([day, list]) => [day, runs(list)] as const)
  }, [found])

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading text-ink">Activity</h1>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
          {/* On a phone the search takes the row; the date and app menus sit under it. */}
          <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md bg-control px-2.5 max-sm:basis-full sm:w-56 sm:flex-none">
            <Search className="size-3.5 shrink-0 text-muted-ink" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search coins or apps"
              aria-label="Search activity"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-faint"
            />
          </label>
          <SinceMenu value={since} onChange={setSince} />
          {connections.length > 1 && (
            <AppMenu
              value={app}
              apps={connections.map((c) => ({ id: c.connectionId, venue: c.venue }))}
              onChange={setApp}
            />
          )}
        </div>
      </div>
      <Tabs value={filter} onValueChange={setFilter} className="mb-5">
        <TabsList aria-label="Kind of activity">
          {FILTERS.map((f) => (
            <TabsTrigger key={f} value={f}>
              {FILTER_LABEL[f]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {loading ? (
        <Loading label="Loading activity" className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14 rounded-md" />
          ))}
        </Loading>
      ) : activity.isError && filter !== 'chain' ? (
        <InlineAlert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={() => activity.refetch()}>
              Try again
            </Button>
          }
        >
          {friendlyError(activity.error, 'Activity didn’t load.')}
        </InlineAlert>
      ) : empty ? (
        <EmptyState
          icon={History}
          title={
            since
              ? `No ${NOUN[filter]} ${since === 'today' ? 'today' : `in the ${SINCE[since].label.toLowerCase()}`}`
              : `No ${NOUN[filter]}${elsewhere.data ? ` in ${MODE_NAME[mode]}` : ''} yet`
          }
          body={
            filter === 'chain'
              ? hasWallet
                ? `Your wallets have no transactions in the last ${WALLET_HISTORY.days} days.`
                : `Connect a wallet (Trust or Gram) on ${MODE_NAME[mode]} and its transactions show here.`
              : elsewhere.data
                ? `You have some in ${MODE_NAME[otherMode(mode)]}.`
                : 'Your trades and connected apps show up here.'
          }
          action={
            elsewhere.data ? (
              <ShowModeButton mode={otherMode(mode)} variant="primary" />
            ) : filter !== 'all' || app || since ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setApp(null)
                  setSince(null)
                  setFilter('all')
                }}
              >
                Show everything
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          {days.map(([day, list]) => (
            <section key={day} aria-label={day}>
              <h2 className="mb-2 text-sm font-medium text-muted-ink">{day}</h2>
              <Card as="div" padded={false} className="overflow-hidden">
                <ul>
                  {list.map((shown) =>
                    shown.type === 'group' ? (
                      <CoinGroup key={shown.key} coin={shown.coin} items={shown.items} />
                    ) : shown.row.type === 'soba' ? (
                      <ActivityRow key={shown.row.key} item={shown.row.item} />
                    ) : (
                      <WalletTxRow key={shown.row.key} tx={shown.row.tx} />
                    ),
                  )}
                </ul>
              </Card>
            </section>
          ))}
          {filter !== 'chain' && activity.hasNextPage && (
            <Button
              variant="ghost"
              size="sm"
              className="self-center"
              onClick={() => void activity.fetchNextPage()}
              disabled={activity.isFetchingNextPage}
            >
              {activity.isFetchingNextPage ? 'Loading…' : 'Show older'}
            </Button>
          )}
          {chainWanted && wallets.isError && (
            <p className="text-center text-xs text-faint">Wallet transactions can’t be read right now.</p>
          )}
        </div>
      )}
    </>
  )
}

/** "+0.5 ETH", "−100 USDC": one move, signed by its direction. */
function moveText(m: WalletTx['moves'][number]): string {
  const amount = m.amount === null ? '' : `${compactQty(m.amount)} `
  return `${m.dir === 'in' ? '+' : '−'}${amount}${m.asset}`
}

const TX_ICON = { in: ArrowDownLeft, out: ArrowUpRight, swap: ArrowLeftRight, call: SquareFunction } as const
const TX_WORD = { in: 'Received', out: 'Sent', swap: 'Swapped', call: 'Contract call' } as const

/** One on-chain transaction from a wallet: what moved, with whom, and its explorer link. */
function WalletTxRow({ tx }: { tx: WalletTx }) {
  const Icon = TX_ICON[tx.kind]
  const outs = tx.moves.filter((m) => m.dir === 'out')
  const ins = tx.moves.filter((m) => m.dir === 'in')
  const what =
    tx.kind === 'swap'
      ? `${outs.map(moveText).join(', ')} → ${ins.map(moveText).join(', ')}`
      : tx.moves.map(moveText).join(', ')
  return (
    <li className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-b-0 sm:px-5">
      <span className="relative shrink-0">
        <VenueLogo venue={tx.venue} size="md" />
        <span
          className={cn(
            'absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full ring-2 ring-surface',
            tx.ok ? 'bg-raised text-ink' : 'bg-down text-on-down',
          )}
        >
          {tx.ok ? <Icon className="size-2.5" aria-hidden /> : <X className="size-2.5" aria-hidden />}
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-md', tx.ok ? 'text-ink' : 'text-down')}>
          {!tx.ok && <span className="sr-only">Failed: </span>}
          {TX_WORD[tx.kind]} {what}
        </p>
        <p className="truncate text-xs text-muted-ink">
          On-chain · {tx.network}
          {tx.counterparty
            ? ` · ${tx.kind === 'in' ? 'from' : tx.kind === 'out' ? 'to' : 'with'} ${tx.counterparty}`
            : ''}
          {` · ${clock(tx.at)}`}
        </p>
      </div>
      {tx.valueUsd !== null && <Money value={tx.valueUsd} className="text-sm text-body max-sm:hidden" />}
      {!tx.ok && <Badge tone="down">Failed</Badge>}
      {tx.explorerUrl && (
        <a
          href={tx.explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`View on the ${tx.network} explorer (opens in a new tab)`}
          className="touch-target grid size-8 shrink-0 place-items-center rounded-sm text-muted-ink hover:bg-control hover:text-ink"
        >
          <ExternalLink className="size-4" aria-hidden />
        </a>
      )}
    </li>
  )
}

/** What a day shows: a record, or a run of trades on one coin and app shown as one row. */
type Shown = { type: 'one'; row: Row } | { type: 'group'; key: string; coin: string; items: ActivityDto[] }

/** Consecutive trades on the same coin and app join into one row; a failed one stays on its own. */
function runs(list: Row[]): Shown[] {
  const out: Shown[] = []
  const groups = new Map<string, Extract<Shown, { type: 'group' }>>()
  for (const row of list) {
    const item = row.type === 'soba' && row.item.status !== 'failed' ? row.item : null
    const coin = item ? coinOf(item) : null
    if (item && coin) {
      // Every trade on this coin and app that day joins the row placed at its newest.
      const key = `${coin}:${item.venue ?? ''}`
      const group = groups.get(key)
      if (group) group.items.push(item)
      else {
        const fresh = { type: 'group' as const, key: `g-${row.key}`, coin, items: [item] }
        groups.set(key, fresh)
        out.push(fresh)
      }
      continue
    }
    out.push({ type: 'one', row })
  }
  // A coin traded once that day is just its record.
  return out.map((shown): Shown => {
    if (shown.type !== 'group' || shown.items.length > 1) return shown
    const item = shown.items[0]!
    return { type: 'one', row: { type: 'soba', item, at: Date.parse(item.createdAt), key: item.id } }
  })
}

/** A record's dollar amount, from its summary's tail ("$70.29"). */
function amountOf(item: ActivityDto): number {
  const tail = splitSummary(item.summary)[1] ?? ''
  const n = Number(tail.replace(/[^0-9.]/g, ''))
  return tail.includes('$') && Number.isFinite(n) ? n : 0
}

/** A run of trades on one coin: "SOL · 6 trades", the total, and the trades themselves when opened. */
function CoinGroup({ coin, items }: { coin: string; items: ActivityDto[] }) {
  const [open, setOpen] = useState(false)
  const first = items[0]!
  const venue = first.venue ? VENUES[first.venue as VenueId] : null
  const total = items.reduce((sum, i) => sum + amountOf(i), 0)
  const newest = Date.parse(first.createdAt)
  const oldest = Date.parse(items.at(-1)!.createdAt)
  return (
    <li className="border-b border-hairline last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5"
      >
        <RecordMark item={first} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-md text-ink">
            {coin} · {items.length} trades
          </span>
          <span className="block truncate text-xs text-muted-ink">
            {venue ? `${venue.name} · ` : ''}
            {clock(oldest) === clock(newest) ? clock(newest) : `${clock(oldest)}–${clock(newest)}`}
          </span>
        </span>
        {total > 0 && (
          <span className="num shrink-0 text-sm text-body max-sm:hidden">{formatUsd(total)}</span>
        )}
        <ChevronDown
          className={cn('size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <ul className="border-t border-hairline bg-sunken/40 pl-5">
          {items.map((i) => (
            <ActivityRow key={i.id} item={i} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** The coin a record is about (a fill's market, an order's symbol), when it names one. */
function coinOf(item: ActivityDto): string | null {
  const d = item.detail as { fill?: { market?: unknown }; order?: { symbol?: unknown }; symbol?: unknown }
  const symbol = d.fill?.market ?? d.order?.symbol ?? d.symbol
  return typeof symbol === 'string' && /^[A-Za-z0-9]{1,12}$/.test(symbol) ? symbol : null
}

const STATUS_WORD: Partial<
  Record<ActivityDto['status'], { tone: 'down' | 'warn' | 'neutral' | 'accent'; label: string }>
> = {
  failed: { tone: 'down', label: 'Failed' },
  partial: { tone: 'warn', label: 'Partly done' },
  pending: { tone: 'accent', label: 'Waiting' },
  proposed: { tone: 'accent', label: 'Asked' },
  muted: { tone: 'neutral', label: 'Muted' },
  expired: { tone: 'neutral', label: 'Expired' },
  skipped: { tone: 'neutral', label: 'Skipped' },
}

/** What a record is about: the coin with its app as a badge, the app, or the kind's icon. */
function RecordMark({ item }: { item: ActivityDto }) {
  const coin = coinOf(item)
  const venue = item.venue as VenueId | null
  if (coin)
    return (
      <span className="relative shrink-0">
        <AssetIcon symbol={coin} size="md" />
        {venue && (
          <span className="absolute -right-1 -bottom-1 rounded-full ring-2 ring-surface">
            <VenueLogo venue={venue} size="xs" />
          </span>
        )}
      </span>
    )
  if (venue) return <VenueLogo venue={venue} size="md" />
  return (
    <span className="grid size-7 shrink-0 place-items-center rounded-sm bg-control text-muted-ink">
      {item.kind === 'shortcut' ? (
        <Zap className="size-4" aria-hidden />
      ) : (
        <Bell className="size-4" aria-hidden />
      )}
    </span>
  )
}

/** One of Sōba's own records: one line, the amount on the right; its receipt opens beside the list. */
export function ActivityRow({ item }: { item: ActivityDto }) {
  const [open, setOpen] = useState(false)
  const venue = item.venue ? VENUES[item.venue as VenueId] : null
  const appName = activityAppName(item) ?? venue?.name ?? ''
  const failed = item.status === 'failed'
  const status = STATUS_WORD[item.status]
  const venueRef = typeof item.detail.venueRef === 'string' ? item.detail.venueRef : null
  // Wallet sends: the transaction on a block explorer (an https link Sōba built from the chain).
  const txUrl =
    typeof item.detail.url === 'string' && item.detail.url.startsWith('https://') ? item.detail.url : null
  const note = typeof item.detail.note === 'string' ? item.detail.note : null
  const market = typeof item.detail.market === 'string' ? item.detail.market : null
  // Sent by voice: what the wearer said, word for word, as the speech model heard it.
  const heard =
    item.detail.via === 'voice' && typeof item.detail.heard === 'string' ? item.detail.heard : null
  const [headline, tail] = splitSummary(item.summary)
  const at = Date.parse(item.createdAt)
  const where = venue && item.mode ? `${appName} ${modeTagFor(item.venue as VenueId, item.mode)}` : null

  return (
    <li className="border-b border-hairline last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5"
      >
        <RecordMark item={item} />
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-md', failed ? 'text-down' : 'text-ink')}>{headline}</span>
          <span className="block truncate text-xs text-muted-ink">
            {venue ? appName : (KIND_LABEL[item.kind] ?? item.kind)}
            {heard ? ' · by voice' : ''}
            {` · ${clock(at)}`}
          </span>
        </span>
        {tail && <span className="num shrink-0 text-sm text-body max-sm:hidden">{tail}</span>}
        {status && <Badge tone={status.tone}>{status.label}</Badge>}
      </button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title={headline}
        description={[KIND_LABEL[item.kind] ?? item.kind, where].filter(Boolean).join(' · ')}
        icon={<RecordMark item={item} />}
        width="sm"
      >
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted-ink">Result</dt>
          <dd className={failed ? 'text-down' : 'text-ink'}>{status?.label ?? 'Done'}</dd>
          {tail && (
            <>
              <dt className="text-muted-ink">Amount</dt>
              <dd className="num text-ink">{tail}</dd>
            </>
          )}
          {heard && (
            <>
              <dt className="text-muted-ink">You said</dt>
              <dd className="text-ink">“{heard}”</dd>
            </>
          )}
          {market && (
            <>
              <dt className="text-muted-ink">Market</dt>
              <dd className="text-ink">{market}</dd>
            </>
          )}
          {venueRef && (
            <>
              <dt className="text-muted-ink">{venue?.name ?? 'App'} receipt</dt>
              <dd className="num truncate font-mono text-ink">{venueRef}</dd>
            </>
          )}
          {note && (
            <>
              <dt className="text-muted-ink">Status</dt>
              <dd className="text-ink">{note}</dd>
            </>
          )}
          <dt className="text-muted-ink">When</dt>
          <dd className="text-ink">
            {new Date(at).toLocaleString('en-GB', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </dd>
        </dl>
        <div className="mt-5 flex flex-wrap gap-2">
          {venue && item.venue && item.kind !== 'connect' && item.kind !== 'disconnect' && (
            <Link href={appRoute(item.venue)} className={buttonClasses('secondary', 'sm')}>
              Open {venue.name}
            </Link>
          )}
          {txUrl && (
            <a
              href={txUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses('ghost', 'sm')}
            >
              <ExternalLink className="size-4" aria-hidden />
              On the explorer
            </a>
          )}
        </div>
      </ResponsiveSheet>
    </li>
  )
}

/** The app filter in the address (`?app=<connection id>`). */
function useAppParam() {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const app = params.get('app')
  const set = useCallback(
    (next: string | null) => {
      const q = new URLSearchParams(params.toString())
      if (next) q.set('app', next)
      else q.delete('app')
      const query = q.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [params, router, pathname],
  )
  return [app, set] as const
}

function useSinceParam() {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const raw = params.get('since')
  const since = raw && raw in SINCE ? (raw as Since) : null
  const set = useCallback(
    (next: Since | null) => {
      const q = new URLSearchParams(params.toString())
      if (next) q.set('since', next)
      else q.delete('since')
      const query = q.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [params, router, pathname],
  )
  return [since, set] as const
}

/** The date filter: any time, or today and the past 7, 30 or 90 days. */
function SinceMenu({ value, onChange }: { value: Since | null; onChange: (next: Since | null) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-control px-2.5 text-sm font-medium text-ink transition-colors hover:bg-control-hover">
        {value ? SINCE[value].label : 'Any time'}
        <ChevronDown className="size-3.5 text-muted-ink" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onChange(null)}>Any time</DropdownMenuItem>
        {(Object.keys(SINCE) as Since[]).map((s) => (
          <DropdownMenuItem key={s} onSelect={() => onChange(s)}>
            {SINCE[s].label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The app filter: every connected app with its logo. */
function AppMenu({
  value,
  apps,
  onChange,
}: {
  value: string | null
  apps: { id: string; venue: VenueId }[]
  onChange: (id: string | null) => void
}) {
  const current = apps.find((a) => a.id === value)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-8 items-center gap-1.5 rounded-md bg-control px-2.5 text-sm font-medium text-ink transition-colors hover:bg-control-hover">
        {current ? <VenueLogo venue={current.venue} size="xs" /> : null}
        {current ? VENUES[current.venue].name : 'All apps'}
        <ChevronDown className="size-3.5 text-muted-ink" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onChange(null)}>All apps</DropdownMenuItem>
        {apps.map((a) => (
          <DropdownMenuItem key={a.id} onSelect={() => onChange(a.id)}>
            <VenueLogo venue={a.venue} size="xs" />
            {VENUES[a.venue].name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
