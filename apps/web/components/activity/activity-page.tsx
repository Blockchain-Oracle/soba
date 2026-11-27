'use client'

import { modeTagFor, VENUES, type VenueId, WALLET_HISTORY, type WalletTx } from '@soba/core'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  History,
  SkipForward,
  SquareFunction,
  X,
  Zap,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo, useState } from 'react'
import { MODE_NAME, otherMode, ShowModeButton } from '@/components/app/mode-switch'
import { VenueLogo } from '@/components/kit/asset-icon'
import { Money } from '@/components/kit/money'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { PageHeader } from '@/components/ui/page-header'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { useTabParam } from '@/components/ui/tabs'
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
  swaps: 'swaps or moves',
  alerts: 'alerts',
  connections: 'app changes',
  shortcuts: 'shortcut runs',
  chain: 'wallet transactions',
}

const FILTERS: Filter[] = ['all', 'orders', 'swaps', 'chain', 'alerts', 'shortcuts', 'connections']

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
 * Activity (plan R4-5): one list of everything, newest first: Sōba's trades
 * from the glasses and website with each app's receipt, fills from anywhere,
 * alerts and shortcut runs, app changes, and your wallets' own on-chain
 * transactions with their explorer links.
 */
export function ActivityPage() {
  // Filters live in the address (an alert toast opens ?kind=alerts; an app page links ?app=<id>).
  const [filter, setFilter] = useTabParam(FILTERS, 'kind')
  const [app, setApp] = useAppParam()
  const sobaKind: ActivityKind = filter === 'chain' ? 'all' : filter
  const activity = useActivity(sobaKind, 30, app ?? undefined)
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
        if (tx.at < oldest || recordedBySoba(tx, items) || (app && tx.connectionId !== app)) continue
        out.push({ type: 'chain', tx, at: tx.at, key: tx.id })
      }
    }
    return out.sort((a, b) => b.at - a.at)
  }, [filter, items, wallets.data, chainWanted, activity.hasNextPage, app])

  const loading = filter === 'chain' ? wallets.isPending : activity.isPending
  const empty = !loading && rows.length === 0
  const elsewhere = useOtherModeHasActivity(sobaKind, empty && filter !== 'chain')
  const days = useMemo(() => {
    const byDay = new Map<string, Row[]>()
    for (const row of rows) {
      const label = dayLabel(row.at)
      byDay.set(label, [...(byDay.get(label) ?? []), row])
    }
    return [...byDay.entries()]
  }, [rows])

  return (
    <>
      <PageHeader
        title="Activity"
        description="Your trades, wallet transactions, alerts and app changes, with each one’s receipt."
      />
      <SegmentedControl
        label="Activity type"
        value={filter}
        onChange={(value) => setFilter(value as Filter)}
        options={[
          { value: 'all', label: 'All' },
          { value: 'orders', label: 'Trades' },
          { value: 'swaps', label: 'Swaps' },
          { value: 'chain', label: 'On-chain' },
          { value: 'alerts', label: 'Alerts' },
          { value: 'shortcuts', label: 'Shortcuts' },
          { value: 'connections', label: 'Apps' },
        ]}
        className="no-scrollbar mb-3 max-w-full overflow-x-auto"
      />
      {connections.length > 1 && (
        <fieldset aria-label="App" className="no-scrollbar mb-5 flex max-w-full gap-2 overflow-x-auto">
          <AppChip on={!app} onClick={() => setApp(null)}>
            All apps
          </AppChip>
          {connections.map((c) => (
            <AppChip key={c.connectionId} on={app === c.connectionId} onClick={() => setApp(c.connectionId)}>
              <VenueLogo venue={c.venue} size="xs" />
              {VENUES[c.venue].name}
            </AppChip>
          ))}
        </fieldset>
      )}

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
          title={`No ${NOUN[filter]}${elsewhere.data ? ` in ${MODE_NAME[mode]}` : ''} yet`}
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
            ) : filter !== 'all' || app ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setApp(null)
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
                  {list.map((row) =>
                    row.type === 'soba' ? (
                      <ActivityRow key={row.key} item={row.item} />
                    ) : (
                      <WalletTxRow key={row.key} tx={row.tx} />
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

/** One of Sōba's own records: what was done, how it ended, and (opened) its receipt. */
export function ActivityRow({ item }: { item: ActivityDto }) {
  const [open, setOpen] = useState(false)
  const venue = item.venue ? VENUES[item.venue as VenueId] : null
  const failed = item.status === 'failed'
  // A shortcut that expired or was skipped sent nothing: quiet, like a muted alert.
  const muted = item.status === 'muted' || item.status === 'expired' || item.status === 'skipped'
  const alert = item.kind === 'alert' || item.status === 'notified'
  const shortcut = item.kind === 'shortcut'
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

  return (
    <li className="border-b border-hairline last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5"
      >
        <span className="relative shrink-0">
          {item.venue ? (
            <VenueLogo venue={item.venue as VenueId} size="md" />
          ) : (
            <span className="grid size-7 place-items-center rounded-sm bg-control text-muted-ink">
              {shortcut ? (
                <Zap className="size-4" aria-hidden />
              ) : (
                alert && <Bell className="size-4" aria-hidden />
              )}
            </span>
          )}
          <span
            className={cn(
              'absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full ring-2 ring-surface',
              failed
                ? 'bg-down text-on-down'
                : muted
                  ? 'bg-control text-muted-ink'
                  : 'bg-accent text-on-accent',
            )}
          >
            {failed ? (
              <X className="size-2.5" aria-hidden />
            ) : item.status === 'expired' ? (
              <Clock className="size-2.5" aria-hidden />
            ) : item.status === 'skipped' ? (
              <SkipForward className="size-2.5" aria-hidden />
            ) : muted ? (
              <BellOff className="size-2.5" aria-hidden />
            ) : item.status === 'proposed' ? (
              <Zap className="size-2.5" aria-hidden />
            ) : alert ? (
              <Bell className="size-2.5" aria-hidden />
            ) : (
              <Check className="size-2.5" aria-hidden />
            )}
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn('truncate text-md', failed ? 'text-down' : 'text-ink')}>
            {failed && <span className="sr-only">Failed: </span>}
            {headline}
          </p>
          {/* A fill's value or a market's name (the summary's tail) joins this line, so the headline fits. */}
          <p className="truncate text-xs text-muted-ink">
            {KIND_LABEL[item.kind] ?? item.kind}
            {/* The logo already names the app; a phone leaves out its name and network. */}
            {venue && item.mode ? (
              <span className="max-sm:hidden">{` · ${venue.name} ${modeTagFor(item.venue as VenueId, item.mode)}`}</span>
            ) : null}
            {heard ? ' · by voice' : ''}
            {` · ${clock(at)}`}
            {tail ? ` · ${tail}` : ''}
          </p>
        </div>
        {txUrl && (
          <a
            href={txUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label="View on the explorer (opens in a new tab)"
            className="touch-target grid size-8 shrink-0 place-items-center rounded-sm text-muted-ink hover:bg-control hover:text-ink"
          >
            <ExternalLink className="size-4" aria-hidden />
          </a>
        )}
        <ChevronDown
          className={cn('size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <dl className="mx-4 mb-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 rounded-md bg-raised p-3 text-sm sm:mx-5">
          <dt className="text-muted-ink">Result</dt>
          <dd className={failed ? 'text-down' : 'text-ink'}>
            {failed ? 'Failed' : muted ? 'Muted: kept here, not shown on the lens' : alert ? 'Shown' : 'Done'}
          </dd>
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
          {venue && item.venue && item.kind !== 'connect' && item.kind !== 'disconnect' && (
            <>
              <dt className="text-muted-ink">Where</dt>
              <dd>
                <Link href={appRoute(item.venue)} className="font-medium text-accent-ink hover:underline">
                  Open {venue.name}
                </Link>
              </dd>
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
      )}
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

function AppChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium whitespace-nowrap transition-colors',
        on ? 'bg-raised text-ink ring-1 ring-hairline' : 'text-muted-ink hover:bg-raised hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}
