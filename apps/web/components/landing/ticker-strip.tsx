'use client'

import type { Ticker } from '@soba/core'
import { formatCents, formatUsdPrice } from '@soba/glass-format'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { API_ORIGIN } from '@/lib/config'
import { cn } from '@/lib/utils'
import { useDemoFeed } from './demo-feed'

const pct = (value: number) => `${value >= 0 ? '+' : '−'}${Math.abs(value * 100).toFixed(2)}%`
/** One full pass of the banner, in seconds: slow enough to read a price as it goes by. */
const PASS_S = 48

/**
 * The live banner across the top:
 * Hyperliquid mids with their 24-hour change and real coin marks, and one
 * prediction market people are trading now, moving slowly from right to left.
 * Real numbers, refreshed every few seconds. Pointing at it holds it still;
 * with reduced motion it stands still and scrolls by hand. Until the first
 * prices arrive it shows their shapes, never an empty bar.
 */
export function TickerStrip() {
  const feed = useDemoFeed()
  const own = useOwnTicker(!feed.provided)
  const ticker = feed.provided ? feed.ticker : own
  const live = feed.provided ? feed.live : own !== null
  const quotes = ticker?.quotes ?? []
  const market = ticker?.market

  const items = (copy: number) => (
    <ul
      aria-hidden={copy > 0 || undefined}
      className="flex shrink-0 items-center gap-8 pr-8 [animation:soba-banner_var(--pass)_linear_infinite] group-hover:[animation-play-state:paused] motion-reduce:animate-none"
    >
      {quotes.map((q) => (
        <li key={q.symbol} className="num flex shrink-0 items-center gap-2">
          {/* The coin's real mark, the same icon as on Markets. */}
          <AssetIcon symbol={q.symbol} size="sm" />
          <span className="font-semibold text-on-stage">{q.symbol}</span>
          <span className="text-on-stage-dim">{formatUsdPrice(q.price)}</span>
          {q.changePct !== null && (
            <span className={q.changePct >= 0 ? 'text-up' : 'text-down'}>{pct(q.changePct)}</span>
          )}
        </li>
      ))}
      {market && (
        <li className="flex shrink-0">
          <a
            href={market.url}
            target="_blank"
            rel="noreferrer"
            tabIndex={copy > 0 ? -1 : undefined}
            className="num flex items-center gap-2 text-on-stage-dim transition-colors hover:text-on-stage"
          >
            <Image
              src="/logos/polymarket.png"
              alt=""
              className="size-5 rounded-[5px]"
              width={20}
              height={20}
            />
            <span className="sr-only">Polymarket: </span>
            <span className="max-w-[340px] truncate">{market.title}</span>
            <span className="font-semibold text-on-stage">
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
        </li>
      )}
    </ul>
  )

  return (
    <section
      aria-label="Live markets"
      data-theme="dark"
      className="relative flex h-9 items-center border-b border-white/6 bg-[#050706]/95 text-[13px] backdrop-blur-md"
    >
      <span className="z-10 flex h-full shrink-0 items-center gap-1.5 bg-[#050706] pr-3 pl-4 font-medium text-on-stage-dim">
        <span
          aria-hidden
          className={cn('size-1.5 rounded-full', live ? 'animate-pulse bg-status' : 'bg-on-stage-dim')}
        />
        Live
      </span>
      {quotes.length ? (
        <div
          className="group flex min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_4%,#000_96%,transparent)] motion-reduce:overflow-x-auto"
          style={{ ['--pass' as string]: `${PASS_S}s` }}
        >
          {items(0)}
          {items(1)}
        </div>
      ) : (
        // The prices' shapes until the first ones arrive.
        <div aria-hidden className="flex min-w-0 flex-1 items-center gap-8 overflow-hidden pl-1">
          {[88, 76, 82, 92, 70, 240].map((w, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholder shapes
              key={i}
              className="h-3.5 shrink-0 animate-pulse rounded-full bg-white/10"
              style={{ width: w }}
            />
          ))}
        </div>
      )}
      <style>{'@keyframes soba-banner{from{transform:translateX(0)}to{transform:translateX(-100%)}}'}</style>
    </section>
  )
}

/** Banner prices for pages without the landing's live feed: read now, then every 15 seconds. */
function useOwnTicker(enabled: boolean): Ticker | null {
  const [ticker, setTicker] = useState<Ticker | null>(null)
  useEffect(() => {
    if (!enabled) return
    let stopped = false
    const read = async () => {
      try {
        const response = await fetch(`${API_ORIGIN}/api/demo/ticker`)
        if (response.ok && !stopped) setTicker((await response.json()) as Ticker)
      } catch {}
    }
    void read()
    const timer = setInterval(read, 15_000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [enabled])
  return ticker
}
