'use client'

import type { BetPoint } from '@soba/core'
import type { IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import { useEffect, useRef, useState } from 'react'
import { token } from '@/components/trade/candle-chart'
import { cn } from '@/lib/utils'

/** The colours lines take in order: the first outcome in Sōba's accent, then distinct, quieter hues. */
export const LINE_TOKENS = ['--soba-accent', '--soba-warn', '--soba-up', '--soba-muted'] as const

export interface BetLine {
  key: string
  points: BetPoint[] | undefined
  /** Index into LINE_TOKENS. */
  color: number
}

/**
 * An outcome's chance over time, one line per outcome (Polymarket's event
 * chart), on TradingView's engine: 0–100 %, a crosshair that reports each
 * line's value under it, and lines that redraw as the range changes.
 */
export function BetChart({
  lines,
  intraday,
  onHover,
  label,
  className,
}: {
  lines: BetLine[]
  intraday: boolean
  /** The chance of each line (by key) under the pointer, or null when it leaves. */
  onHover?: (values: Record<string, number> | null) => void
  label: string
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const series = useRef(new Map<string, ISeriesApi<'Line'>>())
  const hover = useRef(onHover)
  hover.current = onHover
  const [lib, setLib] = useState<typeof import('lightweight-charts') | null>(null)

  useEffect(() => {
    let disposed = false
    void import('lightweight-charts').then((m) => {
      if (disposed || !box.current) return
      const c = m.createChart(box.current, {
        autoSize: true,
        layout: {
          background: { type: m.ColorType.Solid, color: 'transparent' },
          fontFamily: 'var(--font-geist), ui-sans-serif, system-ui',
          fontSize: 11,
          attributionLogo: false,
          textColor: token('--soba-muted'),
        },
        grid: { vertLines: { visible: false }, horzLines: { color: token('--soba-hairline') } },
        rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.08 } },
        timeScale: { borderVisible: false, rightOffset: 2 },
        handleScroll: { vertTouchDrag: false },
        crosshair: {
          mode: m.CrosshairMode.Magnet,
          vertLine: {
            style: m.LineStyle.Dashed,
            color: token('--soba-outline'),
            labelBackgroundColor: token('--soba-ink'),
          },
          horzLine: {
            style: m.LineStyle.Dashed,
            color: token('--soba-outline'),
            labelBackgroundColor: token('--soba-ink'),
          },
        },
      })
      c.subscribeCrosshairMove((param) => {
        if (!param.time) return hover.current?.(null)
        const values: Record<string, number> = {}
        for (const [key, s] of series.current) {
          const d = param.seriesData.get(s) as { value?: number } | undefined
          if (d?.value !== undefined) values[key] = d.value / 100
        }
        hover.current?.(values)
      })
      chart.current = c
      setLib(m)
    })
    return () => {
      disposed = true
      chart.current?.remove()
      chart.current = null
      series.current.clear()
    }
  }, [])

  // Redraw only when the data itself changes: a new array with the same points
  // (every render) must not reset the chart, or a hover under the pointer loops.
  const latest = useRef(lines)
  latest.current = lines
  const signature = lines
    .map(
      (l) =>
        `${l.key}:${l.color}:${l.points?.length ?? -1}:${l.points?.at(-1)?.t ?? 0}:${l.points?.at(-1)?.p ?? 0}`,
    )
    .join('|')

  // biome-ignore lint/correctness/useExhaustiveDependencies: `signature` stands for `lines`
  useEffect(() => {
    const c = chart.current
    const lines = latest.current
    if (!lib || !c) return
    c.applyOptions({ timeScale: { timeVisible: intraday, secondsVisible: false } })
    const wanted = new Set(lines.map((l) => l.key))
    for (const [key, s] of series.current) {
      if (!wanted.has(key)) {
        c.removeSeries(s)
        series.current.delete(key)
      }
    }
    for (const line of lines) {
      let s = series.current.get(line.key)
      if (!s) {
        s = c.addSeries(lib.LineSeries, {
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerRadius: 4,
          priceFormat: { type: 'custom', formatter: (v: number) => `${Math.round(v)}%`, minMove: 0.1 },
        })
        series.current.set(line.key, s)
      }
      s.applyOptions({ color: token(LINE_TOKENS[line.color % LINE_TOKENS.length]!) })
      // The CLOB can repeat a timestamp; the chart needs each time once, in order.
      const seen = new Set<number>()
      const data = (line.points ?? [])
        .map((p) => ({ time: Math.floor(p.t / 1000) as UTCTimestamp, value: p.p * 100 }))
        .filter((d) => !seen.has(d.time) && seen.add(d.time))
        .sort((a, b) => a.time - b.time)
      s.setData(data)
    }
    c.timeScale().fitContent()
  }, [lib, signature, intraday])

  const loading = !lib || lines.some((l) => !l.points)
  return (
    <div className={cn('flex flex-col', className)}>
      <div role="img" aria-label={label} className="relative min-h-0 flex-1">
        <div
          ref={box}
          aria-hidden
          className="absolute inset-0"
          onPointerLeave={() => hover.current?.(null)}
        />
        {loading && <div aria-hidden className="skeleton absolute inset-0 rounded-md" />}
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
