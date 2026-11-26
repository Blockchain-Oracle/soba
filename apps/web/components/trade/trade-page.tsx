'use client'

import { SearchX } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AssetIcon } from '@/components/kit/asset-icon'
import { buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { ResponsiveSheet } from '@/components/ui/responsive-sheet'
import { marketPrice } from '@/lib/format'
import { ROUTES } from '@/lib/routes'
import { useMediaQuery } from '@/lib/use-media-query'
import { ChartCard } from './chart-card'
import { CoinPositions } from './coin-positions'
import { MarketHeader } from './market-header'
import { OrderBookCard } from './order-book'
import { TradeTicket } from './trade-ticket'
import { useTradeVenue } from './use-trade-venue'

/**
 * A coin's trade page (Shakuro's terminal in Zentra's frame): the coin line,
 * the chart, the book and trades, the ticket; under them what you hold on the
 * coin. Market data comes from the network the order would go to: Practice
 * trades Hyperliquid Testnet, so its prices are Testnet's.
 */
export function TradePage({ symbol, connectionId = null }: { symbol: string; connectionId?: string | null }) {
  const venue = useTradeVenue(symbol, connectionId)
  const { network, market, stats, mark } = venue
  const [pickedPrice, setPickedPrice] = useState<{ price: number; at: number } | null>(null)
  const phone = useMediaQuery('(max-width: 767px)')
  const [sheet, setSheet] = useState<'long' | 'short' | null>(null)

  if (venue.unlisted) {
    return (
      <Card>
        <EmptyState
          icon={SearchX}
          title={`${symbol} isn’t on Hyperliquid${network === 'test' ? ' Testnet' : ''}`}
          body={
            network === 'test'
              ? 'Testnet lists fewer coins. Pick one from Markets.'
              : 'Pick a coin from Markets.'
          }
          action={
            <Link href={ROUTES.markets} className={buttonClasses('primary', 'sm')}>
              Open Markets
            </Link>
          }
        />
      </Card>
    )
  }

  const ticket = (side?: 'long' | 'short') => (
    <TradeTicket
      key={side ?? 'inline'}
      symbol={symbol}
      connections={venue.canOpen}
      selected={venue.selected}
      onPickConnection={venue.pick}
      mark={mark}
      maxLeverage={market?.maxLeverage ?? 20}
      onlyIsolated={market?.onlyIsolated ?? false}
      pickedPrice={pickedPrice}
      blocked={venue.blocked}
      loading={venue.loading}
      initialSide={side}
    />
  )

  return (
    <>
      <h1 className="sr-only">
        Trade {symbol} · {MODE_NAME[venue.viewMode]}
      </h1>
      <div className="flex flex-col gap-5">
        <MarketHeader symbol={symbol} mode={network} stats={stats} />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_300px_340px]">
          <ChartCard symbol={symbol} mode={network} className="min-h-[460px] lg:row-span-2 2xl:row-span-1" />
          <OrderBookCard
            symbol={symbol}
            mode={network}
            onPickPrice={(price) => setPickedPrice({ price, at: Date.now() })}
            className="order-3 lg:order-none 2xl:col-start-2 2xl:row-start-1"
          />
          {!phone && (
            <Card
              aria-label={`Trade ${symbol}`}
              className="lg:col-start-2 lg:row-start-1 2xl:col-start-3 2xl:row-span-2"
            >
              {ticket()}
            </Card>
          )}
          <CoinPositions symbol={symbol} connections={venue.connections} className="2xl:col-span-2" />
        </div>
      </div>

      {phone && (
        <>
          {/* Phones: the ticket is a sheet from the bottom, opened from a bar over the tab bar. */}
          <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 grid grid-cols-2 gap-2 border-t border-hairline bg-surface/95 p-3 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => setSheet('long')}
              className="flex h-11 items-center justify-center gap-2 rounded-md bg-up text-md font-semibold text-on-up"
            >
              <AssetIcon symbol={symbol} size="xs" />
              Long {symbol}
            </button>
            <button
              type="button"
              onClick={() => setSheet('short')}
              className="flex h-11 items-center justify-center gap-2 rounded-md bg-down text-md font-semibold text-on-down"
            >
              <AssetIcon symbol={symbol} size="xs" />
              Short {symbol}
            </button>
          </div>
          <ResponsiveSheet
            open={sheet !== null}
            onOpenChange={(open) => !open && setSheet(null)}
            title={`Trade ${symbol}`}
            description={mark ? `Now ${marketPrice(mark)}` : undefined}
          >
            {sheet && ticket(sheet)}
          </ResponsiveSheet>
        </>
      )}
    </>
  )
}
