'use client'

import type { Mode } from '@soba/core'
import { ChevronDown, Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Popover } from 'radix-ui'
import { useEffect, useMemo, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { ChangePill } from '@/components/kit/money'
import { WatchStar } from '@/components/markets/markets-page'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { coinPrice, compactMoney, marketPrice, signedPercent } from '@/lib/format'
import { type AssetStats, nextFundingIn } from '@/lib/hl-market'
import { usePerps, useWatchlist } from '@/lib/queries'
import { tradeRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'

/** Jump to another coin: the network's perps, busiest first, filtered as you type. */
function CoinSwitcher({ symbol, mode }: { symbol: string; mode: Mode }) {
  const perps = usePerps(mode)
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const list = useMemo(() => {
    const q = query.trim().toUpperCase()
    return (perps.data ?? []).filter((m) => !q || m.symbol.toUpperCase().includes(q)).slice(0, 40)
  }, [perps.data, query])
  const max = perps.data?.find((m) => m.symbol === symbol)?.maxLeverage
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="flex items-center gap-2.5 rounded-md py-1 pr-2 pl-1 text-left transition-colors hover:bg-control"
          aria-label={`${symbol}, switch coin`}
        >
          <AssetIcon symbol={symbol} size="lg" />
          <span>
            <span className="flex items-center gap-1.5 text-lg font-semibold tracking-[-0.01em] text-ink">
              {symbol}-USD
              <ChevronDown className="size-4 text-muted-ink" aria-hidden />
            </span>
            <span className="block text-xs text-muted-ink">Perpetual{max ? ` · up to ${max}x` : ''}</span>
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          className="z-50 flex max-h-[min(70vh,480px)] w-80 flex-col rounded-lg bg-surface p-2 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <label className="relative mb-2 block">
            <span className="sr-only">Find a coin</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
              aria-hidden
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a coin"
              className="h-9 w-full rounded-md bg-control pr-3 pl-9 text-md text-ink outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent"
            />
          </label>
          <ul className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
            {list.map((m) => (
              <li key={m.symbol}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    router.push(tradeRoute(m.symbol))
                  }}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left hover:bg-control',
                    m.symbol === symbol && 'bg-accent-soft',
                  )}
                >
                  <AssetIcon symbol={m.symbol} size="sm" />
                  <span className="flex-1 text-md font-medium text-ink">{m.symbol}</span>
                  <span className="num text-sm text-body">{coinPrice(m.price)}</span>
                  <span
                    className={cn(
                      'num w-16 text-right text-xs',
                      (m.change24h ?? 0) >= 0 ? 'text-up' : 'text-down',
                    )}
                  >
                    {m.change24h === null ? '—' : signedPercent(m.change24h)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Watch this coin: it joins your watchlist, your glasses and Alerts. */
function CoinStar({ symbol }: { symbol: string }) {
  const watchlist = useWatchlist()
  const id = watchlist.data?.items.find((i) => i.kind === 'coin' && i.symbol === symbol)?.id ?? null
  return <WatchStar symbol={symbol} watchedId={id} />
}

function Stat({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <dt className="text-xs whitespace-nowrap text-muted-ink">{label}</dt>
      <dd className="num mt-0.5 text-sm font-medium whitespace-nowrap text-ink">{children}</dd>
    </div>
  )
}

/** Ticks once a second, for the funding countdown. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/**
 * The coin's line at the top of the trade page (E*TRADE and Zentra): which
 * coin (switchable), its price and day change, then mark, oracle, volume,
 * open interest and funding with the time to the next payment.
 */
export function MarketHeader({
  symbol,
  mode,
  stats,
}: {
  symbol: string
  mode: Mode
  stats: AssetStats | null
}) {
  const now = useNow()
  const price = stats ? (stats.mid ?? stats.mark) : null
  const change = stats && stats.prevDay > 0 ? (stats.mark - stats.prevDay) / stats.prevDay : null
  return (
    <Card className="flex flex-col gap-4">
      {/* The coin, then its price: side by side where there's room, stacked on phones. */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex items-center gap-1">
          <CoinSwitcher symbol={symbol} mode={mode} />
          <CoinStar symbol={symbol} />
        </div>
        <div className="flex items-center gap-2.5">
          {price === null ? (
            <Skeleton className="h-8 w-36" />
          ) : (
            <span className="num text-2xl font-semibold tracking-[-0.02em] text-ink">
              {marketPrice(price)}
            </span>
          )}
          <ChangePill value={change} />
        </div>
      </div>
      {/* Six numbers in full, never cut: three to a row on phones, one row from tablets up. */}
      <dl className="grid grid-cols-3 gap-x-4 gap-y-3 border-t border-hairline pt-3.5 sm:grid-cols-6">
        <Stat label="Mark">{stats ? marketPrice(stats.mark) : '—'}</Stat>
        <Stat label="Oracle">{stats ? marketPrice(stats.oracle) : '—'}</Stat>
        <Stat label="24h volume">{stats ? compactMoney(stats.dayVolumeUsd) : '—'}</Stat>
        <Stat label="Open interest">{stats ? compactMoney(stats.openInterest * stats.oracle) : '—'}</Stat>
        <Stat label="Funding 1h">
          {stats ? (
            <span className={stats.fundingHourly >= 0 ? 'text-up' : 'text-down'}>
              {signedPercent(stats.fundingHourly, 4)}
            </span>
          ) : (
            '—'
          )}
        </Stat>
        <Stat label="Next funding">{nextFundingIn(now)}</Stat>
      </dl>
    </Card>
  )
}
