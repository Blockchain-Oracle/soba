'use client'

import type {
  CandlestickData,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle as LineStyleEnum,
  UTCTimestamp,
} from 'lightweight-charts'
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import { token } from '@/components/trade/candle-chart'
import { useCandles } from '@/lib/hl-market'
import { cn } from '@/lib/utils'

/**
 * The sandbox's live chart (plan R5-6 S3), one per coin (give it `key={coin}`:
 * a coin's candles never land on another's series): Hyperliquid Mainnet candles for one
 * coin, the paper position's entry, liquidation, stop and target as lines,
 * and the "what if" line: drag it (or use the arrow keys) and the paper
 * account re-prices at once, so every alert and shortcut checks against it.
 */

/** How far the handle goes, either way (the API's cap). */
export const MAX_OFFSET = 0.3
/** One arrow-key press moves it this much. */
const KEY_STEP = 0.005

export interface ChartLine {
  price: number
  label: string
  kind: 'entry' | 'liq' | 'stop' | 'target'
}

const time = (ms: number) => Math.floor(ms / 1000) as UTCTimestamp
const clamp = (n: number) => Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, n))
const pct = (offset: number) =>
  `${offset > 0 ? '+' : offset < 0 ? '−' : ''}${Math.abs(offset * 100).toFixed(1)}%`
const usd = (p: number) =>
  `$${p.toLocaleString('en-US', { maximumSignificantDigits: Math.max(5, Math.floor(Math.log10(Math.abs(p) || 1)) + 1) })}`

export function WhatIfChart({
  coin,
  offset,
  onOffset,
  lines,
  className,
}: {
  coin: string
  offset: number
  /** While dragging (`final` false) and on release (`final` true). */
  onOffset: (offset: number, final: boolean) => void
  lines: ChartLine[]
  className?: string
}) {
  const { candles } = useCandles(coin, 'live', '5m')
  const box = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const series = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const drawn = useRef<IPriceLine[]>([])
  const style = useRef<typeof LineStyleEnum | null>(null)
  const extent = useRef<{ min: number; max: number } | null>(null)
  const shown = useRef<{ first: number; count: number } | null>(null)
  const [ready, setReady] = useState(false)
  // The handle sits where the chart draws its price: re-placed whenever the scale may have moved.
  const [, place] = useState(0)
  const [dragging, setDragging] = useState(false)

  const mid = candles?.length ? candles[candles.length - 1]!.c : null
  const whatIf = mid === null ? null : mid * (1 + offset)

  useEffect(() => {
    let disposed = false
    void import('lightweight-charts').then(({ createChart, CandlestickSeries, ColorType, LineStyle }) => {
      if (disposed || !box.current) return
      const c = createChart(box.current, {
        autoSize: true,
        layout: {
          background: { type: ColorType.Solid, color: 'transparent' },
          fontFamily: 'var(--font-geist), ui-sans-serif, system-ui',
          fontSize: 11,
          textColor: token('--soba-muted'),
          attributionLogo: false,
        },
        localization: { priceFormatter: (p: number) => usd(p).slice(1) },
        grid: { vertLines: { visible: false }, horzLines: { color: token('--soba-hairline') } },
        rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.1 } },
        timeScale: { borderVisible: false, rightOffset: 6, barSpacing: 7, timeVisible: true },
        // The page scrolls with a finger; the handle is what moves the price.
        handleScroll: { vertTouchDrag: false },
        handleScale: { axisPressedMouseMove: { price: false, time: true } },
        crosshair: { mode: 0 },
      })
      const up = token('--soba-up')
      const down = token('--soba-down')
      const s = c.addSeries(CandlestickSeries, {
        upColor: up,
        downColor: down,
        wickUpColor: up,
        wickDownColor: down,
        borderVisible: false,
        priceLineVisible: false,
        lastValueVisible: true,
        // The lines (liquidation, stop, the "what if") stay on screen even far from the candles.
        autoscaleInfoProvider: (
          original: () => { priceRange: { minValue: number; maxValue: number } } | null,
        ) => {
          const base = original()
          const e = extent.current
          if (!base || !e) return base
          return {
            ...base,
            priceRange: {
              minValue: Math.min(base.priceRange.minValue, e.min),
              maxValue: Math.max(base.priceRange.maxValue, e.max),
            },
          }
        },
      })
      c.timeScale().subscribeVisibleLogicalRangeChange(() => place((n) => n + 1))
      chart.current = c
      series.current = s
      style.current = LineStyle
      setReady(true)
    })
    return () => {
      disposed = true
      chart.current?.remove()
      chart.current = null
      series.current = null
      drawn.current = []
      shown.current = null
    }
  }, [])

  useEffect(() => {
    const s = series.current
    if (!ready || !s || !candles?.length) return
    const stick = (k: (typeof candles)[number]): CandlestickData => ({
      time: time(k.t),
      open: k.o,
      high: k.h,
      low: k.l,
      close: k.c,
    })
    const first = candles[0]!.t
    const was = shown.current
    if (was && was.first <= first && Math.abs(candles.length - was.count) <= 1)
      s.update(stick(candles[candles.length - 1]!))
    else {
      s.setData(candles.map(stick))
      chart.current?.timeScale().scrollToRealTime()
    }
    shown.current = { first, count: candles.length }
    place((n) => n + 1)
  }, [candles, ready])

  // The position's lines and the "what if" price, kept inside the visible range.
  useEffect(() => {
    const s = series.current
    const L = style.current
    if (!ready || !s || !L) return
    for (const line of drawn.current) s.removePriceLine(line)
    const colour = {
      entry: token('--soba-muted'),
      liq: token('--soba-down'),
      stop: token('--soba-warn'),
      target: token('--soba-up'),
    }
    drawn.current = lines.map((l) =>
      s.createPriceLine({
        price: l.price,
        color: colour[l.kind],
        lineWidth: 1,
        lineStyle: l.kind === 'entry' ? L.Dotted : L.Dashed,
        axisLabelVisible: true,
        title: l.label,
      }),
    )
    const prices = [...lines.map((l) => l.price), ...(whatIf === null ? [] : [whatIf])]
    extent.current = prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null
    place((n) => n + 1)
  }, [lines, ready, whatIf])

  const y = whatIf === null ? null : (series.current?.priceToCoordinate(whatIf) ?? null)

  const offsetAt = (clientY: number): number | null => {
    const s = series.current
    const rect = box.current?.getBoundingClientRect()
    if (!s || !rect || mid === null) return null
    const price = s.coordinateToPrice(clientY - rect.top)
    return price === null ? null : clamp(Number(price) / mid - 1)
  }

  const onDown = (e: PointerEvent) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const onMove = (e: PointerEvent) => {
    if (!dragging) return
    const next = offsetAt(e.clientY)
    if (next !== null) onOffset(next, false)
  }
  const onUp = (e: PointerEvent) => {
    if (!dragging) return
    setDragging(false)
    const next = offsetAt(e.clientY)
    onOffset(next ?? offset, true)
  }
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? KEY_STEP * 4 : KEY_STEP
    const next =
      e.key === 'ArrowUp'
        ? offset + step
        : e.key === 'ArrowDown'
          ? offset - step
          : e.key === 'Home' || e.key === '0'
            ? 0
            : null
    if (next === null) return
    e.preventDefault()
    onOffset(clamp(Math.round(next * 1000) / 1000), true)
  }

  return (
    <div className={cn('relative', className)}>
      <div
        ref={box}
        role="img"
        aria-label={`${coin} on Hyperliquid, live, with your position's lines`}
        className="absolute inset-0"
      />
      {(!ready || !candles) && <div aria-hidden className="skeleton absolute inset-0 rounded-md" />}
      {y !== null && whatIf !== null && (
        <div
          className="pointer-events-none absolute inset-x-0 z-10"
          style={{ top: y, transform: 'translateY(-50%)' }}
        >
          <div className="h-px w-full bg-lens/70 shadow-[0_0_8px_rgba(125,255,180,0.6)]" />
          <div
            role="slider"
            tabIndex={0}
            aria-label={`What if ${coin} moves`}
            aria-valuemin={-MAX_OFFSET * 100}
            aria-valuemax={MAX_OFFSET * 100}
            aria-valuenow={Math.round(offset * 1000) / 10}
            aria-valuetext={`${pct(offset)}, ${usd(whatIf)}`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={onKey}
            className={cn(
              'pointer-events-auto absolute top-1/2 left-3 flex -translate-y-1/2 cursor-ns-resize touch-none items-center gap-2 rounded-full border border-lens/60 bg-[#06100b]/90 px-3 py-1 text-xs font-medium text-lens shadow-[0_0_16px_rgba(125,255,180,0.25)] outline-none select-none focus-visible:ring-2 focus-visible:ring-lens',
              dragging && 'scale-105',
            )}
          >
            <span aria-hidden className="grid gap-0.5">
              <span className="block h-px w-3 bg-lens" />
              <span className="block h-px w-3 bg-lens" />
            </span>
            What if {pct(offset)}
            <span className="text-lens/70 tabular-nums">{usd(whatIf)}</span>
          </div>
        </div>
      )}
    </div>
  )
}
