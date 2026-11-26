'use client'

import { ArrowUpRight, ChevronDown, Search } from 'lucide-react'
import Link from 'next/link'
import { Popover } from 'radix-ui'
import { useMemo, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { ChangePill } from '@/components/kit/money'
import { Card } from '@/components/ui/card'
import { marketPrice } from '@/lib/format'
import { DEFAULT_TRADE_COIN, tradeRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { TradeTicket } from './trade-ticket'
import { useTradeVenue } from './use-trade-venue'

/**
 * Zentra's trade card in the rail: pick a coin, Long or Short at market or a
 * limit, read it back, confirm. The full ticket (stops, TWAP, the book) is
 * one link away on the coin's page.
 */
export function QuickTrade() {
  const [symbol, setSymbol] = useState<string>(DEFAULT_TRADE_COIN)
  const venue = useTradeVenue(symbol)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const list = useMemo(() => {
    const q = query.trim().toUpperCase()
    return (venue.perps.data ?? []).filter((m) => !q || m.symbol.toUpperCase().includes(q)).slice(0, 30)
  }, [venue.perps.data, query])
  const change =
    venue.stats && venue.stats.prevDay > 0
      ? (venue.stats.mark - venue.stats.prevDay) / venue.stats.prevDay
      : null

  return (
    <Card aria-labelledby="quick-trade-title">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="quick-trade-title" className="sr-only">
          Trade
        </h2>
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label={`${symbol}, pick another coin`}
              className="flex items-center gap-2 rounded-md py-1 pr-2 pl-1 hover:bg-control"
            >
              <AssetIcon symbol={symbol} size="sm" />
              <span className="text-md font-semibold text-ink">{symbol}</span>
              <ChevronDown className="size-3.5 text-muted-ink" aria-hidden />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="start"
              sideOffset={6}
              className="z-50 flex max-h-80 w-64 flex-col rounded-lg bg-surface p-2 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0"
            >
              <label className="relative mb-2 block">
                <span className="sr-only">Find a coin</span>
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint"
                  aria-hidden
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a coin"
                  className="h-9 w-full rounded-md bg-control pr-3 pl-8 text-md text-ink outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent"
                />
              </label>
              <ul className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
                {list.map((m) => (
                  <li key={m.symbol}>
                    <button
                      type="button"
                      onClick={() => {
                        setSymbol(m.symbol)
                        setOpen(false)
                        setQuery('')
                      }}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-control',
                        m.symbol === symbol && 'bg-accent-soft',
                      )}
                    >
                      <AssetIcon symbol={m.symbol} size="xs" />
                      <span className="flex-1 text-sm font-medium text-ink">{m.symbol}</span>
                      <span className="num text-xs text-body">{marketPrice(m.price)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <div className="flex items-center gap-2">
          {venue.mark !== null && (
            <span className="num text-md font-semibold text-ink">{marketPrice(venue.mark)}</span>
          )}
          <ChangePill value={change} size="xs" />
        </div>
      </div>
      <TradeTicket
        compact
        symbol={symbol}
        connections={venue.canOpen}
        selected={venue.selected}
        onPickConnection={venue.pick}
        mark={venue.mark}
        maxLeverage={venue.market?.maxLeverage ?? 20}
        onlyIsolated={venue.market?.onlyIsolated ?? false}
        offReason={venue.offReason}
        loading={venue.loading}
      />
      <Link
        href={tradeRoute(symbol)}
        className="mt-3 flex items-center justify-center gap-1 text-sm font-medium text-accent-ink hover:underline"
      >
        Chart, book and more order types <ArrowUpRight className="size-3.5" aria-hidden />
      </Link>
    </Card>
  )
}
