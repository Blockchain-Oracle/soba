'use client'

import type { IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import { useTheme } from 'next-themes'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

export interface ChartPoint {
  t: number
  value: number
}

/** Read a design token's current value (it changes with the theme). */
function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** #rrggbb → rgba(r, g, b, a): the chart library parses colours itself and wants plain ones. */
function withAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return hex
  return `rgba(${Number.parseInt(m[1]!, 16)}, ${Number.parseInt(m[2]!, 16)}, ${Number.parseInt(m[3]!, 16)}, ${alpha})`
}

/**
 * Value or PnL over a range as an area chart (TradingView Lightweight Charts,
 * Apache-2.0, credited with a visible link below it). Quiet chrome: no axes or grid,
 * the line coloured by whether the range is up or down. Scrubbing reports the
 * point under the pointer, so the header can show it.
 */
export function ValueChart({
  points,
  tone,
  onHover,
  label,
  className,
}: {
  points: ChartPoint[]
  tone: 'up' | 'down'
  onHover?: (point: ChartPoint | null) => void
  /** What the line shows, in words, for people who can't see it. */
  label: string
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const series = useRef<ISeriesApi<'Area'> | null>(null)
  const hover = useRef(onHover)
  hover.current = onHover
  const [ready, setReady] = useState(false)
  const { resolvedTheme } = useTheme()

  // The library loads only where a chart is drawn.
  useEffect(() => {
    let disposed = false
    void import('lightweight-charts').then(
      ({ createChart, AreaSeries, ColorType, CrosshairMode, LineStyle }) => {
        if (disposed || !box.current) return
        const c = createChart(box.current, {
          autoSize: true,
          layout: {
            background: { type: ColorType.Solid, color: 'transparent' },
            textColor: token('--soba-caption'),
            fontFamily: 'var(--font-geist), ui-sans-serif, system-ui',
            // Credited with a text link instead: the logo can't be read in dark mode or by screen readers.
            attributionLogo: false,
          },
          grid: { vertLines: { visible: false }, horzLines: { visible: false } },
          rightPriceScale: { visible: false },
          leftPriceScale: { visible: false },
          // The line spans the whole width: no empty margin before the first point or after the last.
          timeScale: { visible: false, borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
          crosshair: {
            mode: CrosshairMode.Magnet,
            vertLine: { labelVisible: false, style: LineStyle.Dashed, width: 1 },
            horzLine: { visible: false, labelVisible: false },
          },
          handleScroll: false,
          handleScale: false,
        })
        const s = c.addSeries(AreaSeries, {
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerRadius: 4,
        })
        c.subscribeCrosshairMove((param) => {
          const point = param.seriesData.get(s) as { value?: number } | undefined
          if (!param.time || point?.value === undefined) hover.current?.(null)
          else hover.current?.({ t: (param.time as number) * 1000, value: point.value })
        })
        chart.current = c
        series.current = s
        setReady(true)
      },
    )
    return () => {
      disposed = true
      chart.current?.remove()
      chart.current = null
      series.current = null
    }
  }, [])

  useEffect(() => {
    if (!ready || !series.current) return
    series.current.setData(
      points.map((p) => ({ time: Math.floor(p.t / 1000) as UTCTimestamp, value: p.value })),
    )
    chart.current?.timeScale().fitContent()
  }, [points, ready])

  // Colours follow the theme and the range's direction.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resolvedTheme changes the tokens read here
  useEffect(() => {
    if (!ready || !series.current || !chart.current) return
    const line = token(tone === 'up' ? '--soba-up' : '--soba-down')
    series.current.applyOptions({
      lineColor: line,
      topColor: withAlpha(line, 0.22),
      bottomColor: withAlpha(line, 0),
      crosshairMarkerBorderColor: token('--soba-panel'),
      crosshairMarkerBackgroundColor: line,
    })
    chart.current.applyOptions({
      layout: { textColor: token('--soba-caption') },
      crosshair: { vertLine: { color: token('--soba-rule') } },
    })
  }, [ready, tone, resolvedTheme])

  return (
    <>
      <div role="img" aria-label={label} className={cn('relative', className)}>
        <div
          ref={box}
          aria-hidden
          className="absolute inset-0"
          onPointerLeave={() => hover.current?.(null)}
        />
        {!ready && (
          <div aria-hidden className="absolute inset-0 animate-pulse rounded-[12px] bg-control/60" />
        )}
      </div>
      <p className="mt-1 text-right text-[11px] text-dim">
        <a
          href="https://www.tradingview.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="touch-target hover:text-caption hover:underline"
        >
          Chart by TradingView<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </>
  )
}
