'use client'

import type { CandlestickData, HistogramData, IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'
import type { Candle } from '@/lib/hl-market'
import { cn } from '@/lib/utils'

/** A design token's current value (it changes with the theme). */
export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** #rrggbb → rgba(): the chart library wants plain colours. */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return hex
  return `rgba(${Number.parseInt(m[1]!, 16)}, ${Number.parseInt(m[2]!, 16)}, ${Number.parseInt(m[3]!, 16)}, ${alpha})`
}

const time = (ms: number) => Math.floor(ms / 1000) as UTCTimestamp

/**
 * Candles with a volume pane under them (ssych ui's Candle Chart layout),
 * drawn by TradingView Lightweight Charts: zoom and scroll, a magnet
 * crosshair that reports the candle under it, and the newest candle moving
 * live. Colours are Sōba's up and down.
 */
export function CandleChart({
  candles,
  intraday,
  onHover,
  label,
  className,
}: {
  candles: Candle[] | null
  /** Show times on the axis (minutes and hours), not just days. */
  intraday: boolean
  onHover?: (candle: Candle | null) => void
  label: string
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const price = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const volume = useRef<ISeriesApi<'Histogram'> | null>(null)
  const byTime = useRef(new Map<number, Candle>())
  const shown = useRef<{ first: number; count: number } | null>(null)
  const hover = useRef(onHover)
  hover.current = onHover
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let disposed = false
    void import('lightweight-charts').then(
      ({ createChart, CandlestickSeries, HistogramSeries, ColorType, CrosshairMode, LineStyle }) => {
        if (disposed || !box.current) return
        const c = createChart(box.current, {
          autoSize: true,
          layout: {
            background: { type: ColorType.Solid, color: 'transparent' },
            fontFamily: 'var(--font-geist), ui-sans-serif, system-ui',
            fontSize: 11,
            attributionLogo: false,
          },
          // Prices as people read them: 58,647.5, not 58647.50.
          localization: {
            priceFormatter: (p: number) =>
              p.toLocaleString('en-US', {
                maximumSignificantDigits: Math.max(6, Math.floor(Math.log10(Math.abs(p) || 1)) + 1),
              }),
          },
          grid: { vertLines: { visible: false }, horzLines: { style: LineStyle.Solid } },
          rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.24 } },
          timeScale: { borderVisible: false, rightOffset: 4, barSpacing: 8 },
          // On a phone a finger sliding up or down scrolls the page, not the chart
          // (sideways still pans the candles, two fingers still zoom).
          handleScroll: { vertTouchDrag: false },
          crosshair: {
            mode: CrosshairMode.Magnet,
            vertLine: { style: LineStyle.Dashed },
            horzLine: { style: LineStyle.Dashed },
          },
        })
        const p = c.addSeries(CandlestickSeries, { borderVisible: false, priceLineStyle: LineStyle.Dotted })
        // Volume sits in the bottom fifth, on its own hidden scale.
        const v = c.addSeries(HistogramSeries, {
          priceScaleId: 'volume',
          priceFormat: { type: 'volume' },
          lastValueVisible: false,
          priceLineVisible: false,
        })
        c.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 }, visible: false })
        c.subscribeCrosshairMove((param) => {
          if (!param.time) return hover.current?.(null)
          hover.current?.(byTime.current.get((param.time as number) * 1000) ?? null)
        })
        chart.current = c
        price.current = p
        volume.current = v
        setReady(true)
      },
    )
    return () => {
      disposed = true
      chart.current?.remove()
      chart.current = null
      price.current = null
      volume.current = null
      shown.current = null
    }
  }, [])

  // Colours come from the tokens; the axis format follows the interval.
  useEffect(() => {
    if (!ready || !chart.current) return
    const up = token('--soba-up')
    const down = token('--soba-down')
    price.current?.applyOptions({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down })
    chart.current.applyOptions({
      layout: { textColor: token('--soba-muted') },
      grid: { horzLines: { color: token('--soba-hairline') } },
      crosshair: {
        vertLine: { color: token('--soba-outline'), labelBackgroundColor: token('--soba-ink') },
        horzLine: { color: token('--soba-outline'), labelBackgroundColor: token('--soba-ink') },
      },
      timeScale: { timeVisible: intraday, secondsVisible: false },
    })
    shown.current = null // repaint the volume bars in the new colours
  }, [ready, intraday])

  // Whole series when the coin or interval changes; afterwards only the newest candle moves.
  useEffect(() => {
    if (!candles) shown.current = null
    if (!ready || !price.current || !volume.current || !candles?.length) return
    const up = withAlpha(token('--soba-up'), 0.35)
    const down = withAlpha(token('--soba-down'), 0.35)
    const bar = (k: Candle): HistogramData => ({ time: time(k.t), value: k.v, color: k.c >= k.o ? up : down })
    const stick = (k: Candle): CandlestickData => ({
      time: time(k.t),
      open: k.o,
      high: k.h,
      low: k.l,
      close: k.c,
    })
    const first = candles[0]!.t
    const last = candles[candles.length - 1]!
    const was = shown.current
    if (was && was.first <= first && candles.length >= was.count - 1 && candles.length <= was.count + 1) {
      price.current.update(stick(last))
      volume.current.update(bar(last))
    } else {
      price.current.setData(candles.map(stick))
      volume.current.setData(candles.map(bar))
      if (!was) chart.current?.timeScale().scrollToRealTime()
    }
    byTime.current = new Map(candles.map((k) => [k.t, k]))
    shown.current = { first, count: candles.length }
  }, [candles, ready])

  return (
    <div className={cn('flex flex-col', className)}>
      <div role="img" aria-label={label} className="relative min-h-0 flex-1">
        <div
          ref={box}
          aria-hidden
          className="absolute inset-0"
          onPointerLeave={() => hover.current?.(null)}
        />
        {(!ready || !candles) && <div aria-hidden className="skeleton absolute inset-0 rounded-md" />}
      </div>
      <p className="mt-1 text-right text-2xs text-faint">
        <a
          href="https://www.tradingview.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="touch-target hover:text-muted-ink hover:underline"
        >
          Chart by TradingView<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  )
}
