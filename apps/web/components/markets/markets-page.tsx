'use client'

import { type Mode, type PerpMarket, VENUES, type VenueId } from '@soba/core'
import { ChevronDown, ChevronUp, Search, Star } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Watchlist } from '@/components/alerts/watchlist'
import { MODE_NAME } from '@/components/app/mode-switch'
import { BetsBrowser } from '@/components/bets/bets-browser'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { Sparkline } from '@/components/kit/sparkline'
import { buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { PageHeader } from '@/components/ui/page-header'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger, useTabParam } from '@/components/ui/tabs'
import { Tip } from '@/components/ui/tooltip'
import { coinPrice, compactMoney, signedPercent } from '@/lib/format'
import { tabsFor } from '@/lib/graph'
import {
  useAddWatch,
  useListings,
  useMe,
  usePerps,
  usePortfolio,
  useRemoveWatch,
  useWatchlist,
} from '@/lib/queries'
import { ROUTES, tradeRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'

type SortKey = 'symbol' | 'price' | 'change' | 'volume' | 'funding' | 'oi'

const COLUMNS: { key: SortKey; label: string; className: string }[] = [
  { key: 'price', label: 'Price', className: 'text-right' },
  // On phones the change sits under the price, so its own header goes.
  { key: 'change', label: '24h', className: 'text-right max-sm:hidden' },
  { key: 'volume', label: 'Volume', className: 'text-right max-lg:hidden' },
  { key: 'funding', label: 'Funding 1h', className: 'text-right max-lg:hidden' },
  { key: 'oi', label: 'Open interest', className: 'text-right max-xl:hidden' },
]

const value = (m: PerpMarket, key: SortKey): number | string => {
  switch (key) {
    case 'symbol':
      return m.symbol
    case 'price':
      return m.price
    case 'change':
      return m.change24h ?? -Infinity
    case 'volume':
      return m.volume24hUsd
    case 'funding':
      return m.fundingHourly
    case 'oi':
      return m.openInterestUsd
  }
}

/**
 * The row grid: star · coin · trend · price · 24h · volume · funding · OI
 * (narrower screens drop the tail; a phone keeps star, coin and price).
 */
const GRID =
  'grid grid-cols-[28px_minmax(0,1fr)_minmax(84px,auto)] items-center gap-3 sm:grid-cols-[28px_minmax(0,1fr)_88px_110px_80px] lg:grid-cols-[28px_minmax(0,1fr)_88px_110px_80px_100px_96px] xl:grid-cols-[28px_minmax(0,1fr)_88px_110px_80px_100px_96px_120px]'

export function WatchStar({ symbol, watchedId }: { symbol: string; watchedId: string | null }) {
  const add = useAddWatch()
  const remove = useRemoveWatch()
  const busy = add.isPending || remove.isPending
  const on = watchedId !== null
  return (
    <Tip label={on ? 'Remove from watchlist' : 'Watch it (lens and alerts)'}>
      <button
        type="button"
        aria-pressed={on}
        aria-label={on ? `Stop watching ${symbol}` : `Watch ${symbol}`}
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation()
          if (watchedId) remove.mutate(watchedId)
          else add.mutate({ kind: 'coin', symbol })
        }}
        className="touch-target grid size-7 place-items-center rounded-sm text-faint transition-colors hover:bg-control hover:text-ink disabled:opacity-50"
      >
        <Star className={cn('size-4', on && 'fill-warn text-warn')} strokeWidth={1.75} aria-hidden />
      </button>
    </Tip>
  )
}

const MARKET_TABS = ['coins', 'bets', 'watchlist'] as const

/** Markets: Hyperliquid's coins, Polymarket's bets, and what you watch. The tab is in the address. */
export function MarketsPage() {
  const [tab, setTab] = useTabParam(MARKET_TABS)
  const watched = useWatchlist().data?.items.length
  const tabs = (
    <TabsList aria-label="Markets" className="mb-4">
      <TabsTrigger value="coins">Coins</TabsTrigger>
      <TabsTrigger value="bets">Bets</TabsTrigger>
      <TabsTrigger value="watchlist" count={watched}>
        Watchlist
      </TabsTrigger>
    </TabsList>
  )
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsContent value="coins">
        <CoinMarkets tabs={tabs} />
      </TabsContent>
      <TabsContent value="bets">
        <PageHeader title="Markets" description="Polymarket · bet on what happens next" />
        {tabs}
        <BetsBrowser />
      </TabsContent>
      <TabsContent value="watchlist">
        <PageHeader title="Markets" description="Coins and bets you follow, with their price alerts" />
        {tabs}
        <Watchlist />
      </TabsContent>
    </Tabs>
  )
}

/**
 * Markets (Coins): every Hyperliquid perp on the network you're viewing, busiest
 * first. A sortable header,
 * one row per asset with its trend, price and change; extended with volume,
 * funding and open interest, and a star that adds it to your watchlist.
 * A row opens the coin's trade page.
 */
function CoinMarkets({ tabs }: { tabs: React.ReactNode }) {
  const me = useMe()
  const mode: Mode = me.data?.viewMode ?? 'live'
  const perps = usePerps(mode)
  const listings = useListings()
  const watchlist = useWatchlist()
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [mine, setMine] = useState(false)
  const portfolio = usePortfolio('me')
  const [sort, setSort] = useState<SortKey>('volume')
  const [descending, setDescending] = useState(true)

  const watched = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of watchlist.data?.items ?? []) if (item.kind === 'coin') map.set(item.symbol, item.id)
    return map
  }, [watchlist.data])

  /** Your apps (in this mode) that can trade each coin: perps where you can open, spot where you can swap. */
  const tradeOn = useMemo(() => {
    const conns = portfolio.data?.connections ?? []
    const lists = new Map((listings.data ?? []).map((l) => [l.connectionId, l.coins]))
    const perps = conns
      .filter((c) => tabsFor(c.venue).includes('open'))
      .map((c) => ({ venue: c.venue, coins: lists.get(c.connectionId) }))
    const spot = conns
      .filter((c) => tabsFor(c.venue).includes('swap'))
      .map((c) => ({
        venue: c.venue,
        coins: new Set([...(c.spot?.coins ?? []), ...(c.spot?.networks ?? []).flatMap((n) => n.coins)]),
      }))
    return (symbol: string): VenueId[] => [
      ...new Set([
        ...perps
          .filter((x) => (x.venue === 'hyperliquid' ? true : (x.coins?.includes(symbol) ?? false)))
          .map((x) => x.venue),
        ...spot.filter((x) => x.coins.has(symbol)).map((x) => x.venue),
      ]),
    ]
  }, [portfolio.data, listings.data])

  const rows = useMemo(() => {
    const q = query.trim().toUpperCase()
    const list = (perps.data ?? []).filter(
      (m) => (!q || m.symbol.toUpperCase().includes(q)) && (!mine || tradeOn(m.symbol).length > 0),
    )
    return list.sort((a, b) => {
      const x = value(a, sort)
      const y = value(b, sort)
      const result = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)
      return descending ? -result : result
    })
  }, [perps.data, query, sort, descending, mine, tradeOn])

  const changeSort = (next: SortKey) => {
    if (sort === next) setDescending((d) => !d)
    else {
      setSort(next)
      setDescending(next !== 'symbol')
    }
  }
  const caret = (key: SortKey) =>
    sort === key ? (
      descending ? (
        <ChevronDown className="size-3" aria-hidden />
      ) : (
        <ChevronUp className="size-3" aria-hidden />
      )
    ) : null

  return (
    <>
      <PageHeader
        title="Markets"
        description={
          me.data
            ? `Hyperliquid perps · ${MODE_NAME[mode]}${mode === 'test' ? ' (Hyperliquid Testnet prices)' : ''}`
            : 'Hyperliquid perps'
        }
        actions={
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <button
              type="button"
              aria-pressed={mine}
              onClick={() => setMine((m) => !m)}
              className={cn(
                'h-10 shrink-0 rounded-md px-3.5 text-sm font-medium transition-colors',
                mine
                  ? 'bg-ink text-surface'
                  : 'bg-surface text-body shadow-xs ring-1 ring-hairline ring-inset hover:bg-control',
              )}
            >
              On my apps
            </button>
            <label className="relative block w-full sm:w-64">
              <span className="sr-only">Find a coin</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
                aria-hidden
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a coin"
                autoComplete="off"
                className="h-10 w-full rounded-md bg-surface pr-3 pl-9 text-md text-ink shadow-xs ring-1 ring-hairline ring-inset outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>
          </div>
        }
      />

      {tabs}
      {perps.isError && (
        <InlineAlert tone="error">
          Hyperliquid can’t be reached right now. This comes back by itself.
        </InlineAlert>
      )}

      <Card padded={false} className="overflow-hidden">
        <div
          className={cn(
            GRID,
            'border-b border-hairline px-4 py-2.5 text-2xs font-medium tracking-[0.06em] text-muted-ink uppercase sm:px-5',
          )}
        >
          <span aria-hidden />
          <button
            type="button"
            onClick={() => changeSort('symbol')}
            className="flex items-center gap-1 text-left uppercase"
          >
            Coin {caret('symbol')}
          </button>
          <span className="text-center max-sm:hidden">24h trend</span>
          {COLUMNS.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => changeSort(c.key)}
              className={cn('flex items-center justify-end gap-1 uppercase', c.className)}
            >
              {c.label} {caret(c.key)}
            </button>
          ))}
        </div>

        {perps.isPending ? (
          <Loading label="Loading markets" className="flex flex-col gap-2 p-4">
            {Array.from({ length: 10 }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows
              <Skeleton key={i} className="h-12" />
            ))}
          </Loading>
        ) : rows.length === 0 ? (
          mine && !query.trim() ? (
            <EmptyState
              icon={Search}
              title={`None of your apps can trade here on ${MODE_NAME[mode]}`}
              body="Approve Sōba to trade on one of them, or connect an exchange."
              action={
                <Link href={ROUTES.connect} className={buttonClasses('secondary', 'sm')}>
                  Open Apps
                </Link>
              }
            />
          ) : (
            <EmptyState
              icon={Search}
              title={`No coin matches “${query}”${mine ? ' on your apps' : ''}`}
              body="Try the ticker, like ETH or HYPE."
            />
          )
        ) : (
          <ul aria-label="Coins">
            {rows.map((m) => {
              const href = tradeRoute(m.symbol)
              const up = (m.change24h ?? 0) >= 0
              return (
                <li key={m.symbol} className="border-b border-hairline last:border-b-0">
                  {/* The row opens the trade page; the star is its own button inside. */}
                  {/* biome-ignore lint/a11y/useSemanticElements: a row with a nested button can't be a link element */}
                  <div
                    role="link"
                    tabIndex={0}
                    onClick={() => router.push(href)}
                    onKeyDown={(e) => e.key === 'Enter' && router.push(href)}
                    className={cn(
                      GRID,
                      'group cursor-pointer px-4 py-2.5 transition-colors hover:bg-raised sm:px-5',
                    )}
                  >
                    <WatchStar symbol={m.symbol} watchedId={watched.get(m.symbol) ?? null} />
                    <span className="flex min-w-0 items-center gap-3">
                      <AssetIcon symbol={m.symbol} size="md" />
                      <span className="min-w-0">
                        <Link
                          href={href}
                          onClick={(e) => e.stopPropagation()}
                          className="block truncate text-md font-semibold text-ink group-hover:text-accent-ink"
                        >
                          {m.symbol}
                        </Link>
                        <span className="flex items-center gap-1.5 text-xs text-muted-ink">
                          {m.maxLeverage}x{m.onlyIsolated ? ' · isolated' : ''}
                          {tradeOn(m.symbol).length > 0 && (
                            <span
                              className="flex items-center -space-x-1"
                              title={`Trade on ${tradeOn(m.symbol)
                                .map((v) => VENUES[v].name)
                                .join(', ')}`}
                            >
                              <span className="sr-only">
                                {` · on ${tradeOn(m.symbol)
                                  .map((v) => VENUES[v].name)
                                  .join(', ')}`}
                              </span>
                              {tradeOn(m.symbol)
                                .slice(0, 3)
                                .map((v) => (
                                  <VenueLogo key={v} venue={v} size="xs" className="ring-2 ring-surface" />
                                ))}
                            </span>
                          )}
                        </span>
                      </span>
                    </span>
                    <span className="flex justify-center max-sm:hidden">
                      {m.spark ? (
                        <Sparkline values={m.spark} width={80} height={28} />
                      ) : (
                        <span className="h-7 w-20 rounded-xs bg-control" aria-hidden />
                      )}
                    </span>
                    <span className="num text-right text-md font-medium text-ink">
                      {coinPrice(m.price)}
                      <span className={cn('block text-xs sm:hidden', up ? 'text-up' : 'text-down')}>
                        {m.change24h === null ? '—' : signedPercent(m.change24h)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'num text-right text-sm font-medium max-sm:hidden',
                        up ? 'text-up' : 'text-down',
                      )}
                    >
                      {m.change24h === null ? '—' : signedPercent(m.change24h)}
                    </span>
                    <span className="num text-right text-sm text-body max-lg:hidden">
                      {compactMoney(m.volume24hUsd)}
                    </span>
                    <span
                      className={cn(
                        'num text-right text-sm max-lg:hidden',
                        m.fundingHourly >= 0 ? 'text-body' : 'text-down',
                      )}
                    >
                      {signedPercent(m.fundingHourly, 4)}
                    </span>
                    <span className="num text-right text-sm text-body max-xl:hidden">
                      {compactMoney(m.openInterestUsd)}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-xs text-faint">
        Funding is paid each hour: positive means longs pay shorts. Star a coin to watch it on your glasses
        and set alerts.
      </p>
    </>
  )
}
