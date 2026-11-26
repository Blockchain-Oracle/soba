'use client'

import { formatCents, formatUsdPrice } from '@soba/glass-format'
import Image from 'next/image'
import { cn } from '@/lib/utils'
import { useDemoFeed } from './demo-feed'

const pct = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(2)}%`

/**
 * The live market strip under the header: Hyperliquid mids with their 24-hour
 * change, and one prediction market people are trading now. Real numbers,
 * refreshed every few seconds; it scrolls sideways on phones.
 */
export function TickerStrip() {
  const { ticker, live } = useDemoFeed()
  if (!ticker || ticker.quotes.length === 0)
    return <div aria-hidden className="h-10 border-b border-hairline" />
  const market = ticker.market

  return (
    <section aria-label="Live markets" className="border-b border-hairline bg-surface">
      <div
        // Scrolls sideways on narrow screens, so keyboards can reach it too.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be focusable
        tabIndex={0}
        className="relative mx-auto flex h-10 max-w-[1284px] items-center gap-6 overflow-x-auto px-4 text-[13px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <span className="flex shrink-0 items-center gap-1.5 font-medium text-muted-ink">
          <span
            aria-hidden
            className={cn('size-1.5 rounded-full', live ? 'animate-pulse bg-status' : 'bg-muted-ink')}
          />
          Live
        </span>
        {ticker.quotes.map((q) => (
          <span key={q.symbol} className="num flex shrink-0 items-center gap-2">
            <span className="font-medium text-ink">{q.symbol}</span>
            <span className="text-body">{formatUsdPrice(q.price)}</span>
            {q.changePct !== null && (
              <span className={q.changePct >= 0 ? 'text-up' : 'text-down'}>{pct(q.changePct)}</span>
            )}
          </span>
        ))}
        {market && (
          <a
            href={market.url}
            target="_blank"
            rel="noreferrer"
            className="num flex min-w-0 shrink-0 items-center gap-2 rounded-[6px] text-body transition-colors hover:text-ink"
          >
            <Image
              src="/logos/polymarket.png"
              alt=""
              className="size-4 rounded-[4px]"
              width={16}
              height={16}
            />
            <span className="sr-only">Polymarket: </span>
            <span className="max-w-[340px] truncate">{market.title}</span>
            <span className="font-medium text-ink">
              {market.outcome} {formatCents(market.price)}
            </span>
            {market.change !== null && Math.abs(market.change) >= 0.005 && (
              <span className={market.change >= 0 ? 'text-up' : 'text-down'}>
                {market.change >= 0 ? '+' : '−'}
                {formatCents(Math.abs(market.change))}
              </span>
            )}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>
    </section>
  )
}
