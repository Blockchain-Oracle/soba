'use client'

import type { Mode } from '@soba/core'
import { useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { marketPrice, sizeDecimals } from '@/lib/format'
import { type BookLevel, type Trade, useBook, useTrades } from '@/lib/hl-market'
import { cn } from '@/lib/utils'

/**
 * The order book and the trades tape. No ready-made component draws a live
 * book (only depth charts), so this is the plan's one hand-built panel, on the
 * kit's tokens: asks over bids, each row's depth as a tinted bar, the spread
 * between them, and any price one click from the ticket.
 */

/** Levels each side shows. */
const DEPTH = 11
/** Aggregation: every tick, or rounded to fewer significant figures (Hyperliquid's own options). */
const GROUPING = [
  { value: 'tick', label: 'Tick', sig: null },
  { value: '5', label: '5', sig: 5 },
  { value: '4', label: '4', sig: 4 },
  { value: '3', label: '3', sig: 3 },
] as const

/**
 * One format for a whole column, so the digits line up: the same number of
 * decimals on every row, or one unit (K, M) for all rows when the biggest
 * needs it (a meme coin's book runs to millions).
 */
function sizeFormat(values: number[]): (v: number) => string {
  const biggest = Math.max(0, ...values)
  if (biggest >= 1_000_000) return (v) => `${(v / 1_000_000).toFixed(2)}M`
  if (biggest >= 100_000) return (v) => `${(v / 1_000).toFixed(1)}K`
  const decimals = sizeDecimals(values)
  return (v) =>
    v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

/** Book and tape prices: no dollar sign on every row (the column says Price). */
const px = (v: number) => marketPrice(v, { dollar: false })

function Side({
  levels,
  kind,
  max,
  size,
  onPick,
}: {
  levels: (BookLevel & { total: number })[]
  kind: 'bid' | 'ask'
  max: number
  size: (v: number) => string
  onPick?: (price: number) => void
}) {
  return (
    <ul
      aria-label={kind === 'ask' ? 'Asks' : 'Bids'}
      className={cn('flex flex-col', kind === 'ask' && 'flex-col-reverse')}
    >
      {levels.map((l) => (
        <li key={l.price}>
          <button
            type="button"
            onClick={() => onPick?.(l.price)}
            className="relative grid h-6 w-full grid-cols-3 items-center px-3 text-xs hover:bg-control/70"
            aria-label={`${kind === 'ask' ? 'Ask' : 'Bid'} ${px(l.price)}, ${size(l.size)}: use this price`}
          >
            <span
              aria-hidden
              className={cn('absolute inset-y-0.5 right-0', kind === 'ask' ? 'bg-down-soft' : 'bg-up-soft')}
              style={{ width: `${Math.min(100, (l.total / max) * 100)}%` }}
            />
            <span
              className={cn('num relative text-left font-medium', kind === 'ask' ? 'text-down' : 'text-up')}
            >
              {px(l.price)}
            </span>
            <span className="num relative text-right text-body">{size(l.size)}</span>
            <span className="num relative text-right text-muted-ink">{size(l.total)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function withTotals(levels: BookLevel[]): (BookLevel & { total: number })[] {
  let total = 0
  return levels.slice(0, DEPTH).map((l) => {
    total += l.size
    return { ...l, total }
  })
}

function BookPanel({
  symbol,
  mode,
  onPick,
}: {
  symbol: string
  mode: Mode
  onPick?: (price: number) => void
}) {
  const [grouping, setGrouping] = useState<(typeof GROUPING)[number]['value']>('tick')
  const sig = GROUPING.find((g) => g.value === grouping)?.sig ?? null
  const book = useBook(symbol, mode, sig)
  const { bids, asks, max, spread, size } = useMemo(() => {
    const b = withTotals(book?.bids ?? [])
    const a = withTotals(book?.asks ?? [])
    const bestBid = book?.bids[0]?.price
    const bestAsk = book?.asks[0]?.price
    return {
      bids: b,
      asks: a,
      max: Math.max(b[b.length - 1]?.total ?? 0, a[a.length - 1]?.total ?? 0, 1e-9),
      spread:
        bestBid && bestAsk
          ? {
              // As many decimals as the prices above it (1.0 beside 1,648.0, not 1).
              text: (bestAsk - bestBid).toLocaleString('en-US', {
                minimumFractionDigits: (px(bestAsk).split('.')[1] ?? '').length,
                maximumFractionDigits: (px(bestAsk).split('.')[1] ?? '').length,
              }),
              pct: (bestAsk - bestBid) / bestAsk,
            }
          : null,
      size: sizeFormat([...b, ...a].flatMap((l) => [l.size, l.total])),
    }
  }, [book])
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between px-3 pb-2">
        <span className="text-xs text-muted-ink">Group</span>
        <SegmentedControl
          size="sm"
          label="Group prices"
          value={grouping}
          onChange={(v) => setGrouping(v as typeof grouping)}
          options={GROUPING.map((g) => ({ value: g.value, label: g.label }))}
        />
      </div>
      <div className="grid grid-cols-3 px-3 pb-1 text-2xs font-medium tracking-[0.06em] text-faint uppercase">
        <span>Price</span>
        <span className="text-right">Size ({symbol})</span>
        <span className="text-right">Total</span>
      </div>
      {!book ? (
        <div className="flex flex-col gap-1 px-3 py-2">
          {Array.from({ length: 14 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows
            <Skeleton key={i} className="h-5" />
          ))}
        </div>
      ) : (
        <>
          <Side levels={asks} kind="ask" max={max} size={size} onPick={onPick} />
          <div className="my-1 flex items-center justify-between bg-raised px-3 py-1.5 text-xs">
            <span className="text-muted-ink">Spread</span>
            <span className="num font-medium text-ink">
              {spread ? `${spread.text} · ${(spread.pct * 100).toFixed(3)}%` : '—'}
            </span>
          </div>
          <Side levels={bids} kind="bid" max={max} size={size} onPick={onPick} />
        </>
      )}
    </div>
  )
}

const time = (at: number) =>
  new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function TradesPanel({ symbol, mode }: { symbol: string; mode: Mode }) {
  const trades: Trade[] = useTrades(symbol, mode, 28)
  const size = sizeFormat(trades.map((t) => t.size))
  return (
    <div className="flex flex-col">
      <div className="grid grid-cols-3 px-3 pb-1 text-2xs font-medium tracking-[0.06em] text-faint uppercase">
        <span>Price</span>
        <span className="text-right">Size ({symbol})</span>
        <span className="text-right">Time</span>
      </div>
      {trades.length === 0 ? (
        <p className="px-3 py-8 text-center text-sm text-muted-ink">Waiting for the next trade…</p>
      ) : (
        <ul aria-label="Latest trades">
          {trades.map((t) => (
            <li key={`${t.id}-${t.at}`} className="grid h-6 grid-cols-3 items-center px-3 text-xs">
              <span className={cn('num font-medium', t.side === 'buy' ? 'text-up' : 'text-down')}>
                {px(t.price)}
              </span>
              <span className="num text-right text-body">{size(t.size)}</span>
              <span className="num text-right text-muted-ink">{time(t.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Book and trades in one card, switched by a segmented control (Shakuro's terminal). */
export function OrderBookCard({
  symbol,
  mode,
  onPickPrice,
  className,
}: {
  symbol: string
  mode: Mode
  onPickPrice?: (price: number) => void
  className?: string
}) {
  const [tab, setTab] = useState<'book' | 'trades'>('book')
  return (
    <Card padded={false} className={cn('flex flex-col overflow-hidden pt-3 pb-2', className)}>
      <div className="mb-2 px-3">
        <SegmentedControl
          size="sm"
          equalWidth
          label="Order book or trades"
          value={tab}
          onChange={(v) => setTab(v as typeof tab)}
          options={[
            { value: 'book', label: 'Order book' },
            { value: 'trades', label: 'Trades' },
          ]}
          className="w-full"
        />
      </div>
      {tab === 'book' ? (
        <BookPanel symbol={symbol} mode={mode} onPick={onPickPrice} />
      ) : (
        <TradesPanel symbol={symbol} mode={mode} />
      )}
    </Card>
  )
}
