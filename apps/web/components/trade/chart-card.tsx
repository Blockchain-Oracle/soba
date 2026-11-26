'use client'

import type { Mode } from '@soba/core'
import { useState } from 'react'
import { Card } from '@/components/ui/card'
import { InlineAlert } from '@/components/ui/inline-alert'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { marketPrice, signedPercent } from '@/lib/format'
import { CANDLE_INTERVALS, type Candle, type CandleInterval, useCandles } from '@/lib/hl-market'
import { cn } from '@/lib/utils'
import { CandleChart } from './candle-chart'

const INTERVAL_LABEL: Record<CandleInterval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
}

/** O H L C and the candle's change, for the candle under the pointer or the newest one (ssych ui's legend). */
function Legend({ candle }: { candle: Candle | undefined }) {
  if (!candle) return <div className="h-5" />
  const change = (candle.c - candle.o) / candle.o
  const tone = change >= 0 ? 'text-up' : 'text-down'
  const item = (label: string, value: string, className?: string) => (
    <span className="flex items-baseline gap-1">
      <span className="text-2xs font-medium tracking-[0.06em] text-faint uppercase">{label}</span>
      <span className={cn('num text-xs font-medium', className ?? 'text-ink')}>{value}</span>
    </span>
  )
  // Plain numbers like the price axis beside them; three even columns on a
  // phone (two rows that line up), one row from tablets up.
  const px = (v: number) => marketPrice(v, { dollar: false })
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-1 sm:flex sm:items-center sm:gap-x-3.5" aria-live="off">
      {item('Open', px(candle.o))}
      {item('High', px(candle.h))}
      {item('Low', px(candle.l))}
      {item('Close', px(candle.c), tone)}
      {item('Chg', signedPercent(change), tone)}
    </div>
  )
}

/**
 * The price chart: interval pills, the OHLC legend, candles and volume
 * (ssych ui's Candle Chart layout on TradingView's engine), live.
 */
export function ChartCard({ symbol, mode, className }: { symbol: string; mode: Mode; className?: string }) {
  const [interval, setCandleInterval] = useState<CandleInterval>('15m')
  const [hovered, setHovered] = useState<Candle | null>(null)
  const { candles, error } = useCandles(symbol, mode, interval)
  const shown = hovered ?? candles?.[candles.length - 1]
  return (
    <Card className={cn('flex flex-col gap-3', className)}>
      {/* Timeframes first, then the candle's numbers right above the candles:
          the same order at every width, so nothing jumps when a label grows. */}
      <SegmentedControl
        size="sm"
        equalWidth
        label="Candle interval"
        value={interval}
        onChange={(v) => setCandleInterval(v as CandleInterval)}
        options={CANDLE_INTERVALS.map((i) => ({ value: i, label: INTERVAL_LABEL[i] }))}
        className="w-full sm:w-fit"
      />
      <Legend candle={shown} />
      {error ? (
        <InlineAlert tone="error">The chart can’t be read from Hyperliquid right now.</InlineAlert>
      ) : (
        <CandleChart
          candles={candles}
          intraday={interval !== '1d'}
          onHover={setHovered}
          label={`${symbol} price, ${INTERVAL_LABEL[interval]} candles`}
          className="min-h-[340px] flex-1"
        />
      )}
    </Card>
  )
}
