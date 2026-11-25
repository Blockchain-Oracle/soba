'use client'

import NumberFlow from '@number-flow/react'
import { HISTORY_RANGES, type HistoryRange, type PortfolioHistory } from '@soba/core'
import { useMemo, useState } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { money, signedMoney, signedPercent } from '@/lib/format'
import { type Source, useHistory, usePortfolio } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { type ChartPoint, ValueChart } from './value-chart'

const RANGE_LABEL: Record<HistoryRange, { tab: string; since: string }> = {
  '1d': { tab: '1D', since: 'past 24 hours' },
  '1w': { tab: '1W', since: 'past week' },
  '1m': { tab: '1M', since: 'past month' },
  all: { tab: 'All', since: 'all time' },
}

type Metric = 'value' | 'pnl'

const USD = { style: 'currency', currency: 'USD', maximumFractionDigits: 0 } as const

function series(history: PortfolioHistory | undefined, metric: Metric): ChartPoint[] {
  if (!history) return []
  const values = metric === 'value' ? history.value : history.pnl
  const out: ChartPoint[] = []
  history.t.forEach((t, i) => {
    const v = values[i]
    if (v !== null && v !== undefined) out.push({ t, value: v })
  })
  return out
}

function pointLabel(t: number, range: HistoryRange): string {
  const d = new Date(t)
  return range === '1d'
    ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: range === 'all' ? 'numeric' : undefined,
      })
}

/**
 * The top of Home: what everything is worth now, how it moved over the range,
 * and the chart. Scrubbing the chart shows that moment's number in the header.
 */
export function Performance({ source }: { source: Source }) {
  const [range, setRange] = useState<HistoryRange>('1d')
  const [metric, setMetric] = useState<Metric>('value')
  const [hovered, setHovered] = useState<ChartPoint | null>(null)
  const portfolio = usePortfolio(source)
  const history = useHistory(source, range)

  const valuePoints = useMemo(() => series(history.data, 'value'), [history.data])
  const pnlPoints = useMemo(() => series(history.data, 'pnl'), [history.data])
  // Value history builds as Sōba records it; until there's a line, show PnL (which venues provide).
  const shortValue = valuePoints.length < 2 && pnlPoints.length >= 2
  const shown: Metric = metric === 'value' && shortValue ? 'pnl' : metric
  const summary = useMemo(() => {
    const pts = shown === 'value' ? valuePoints : pnlPoints
    const what = `${shown === 'value' ? 'Total value' : 'PnL'}, ${RANGE_LABEL[range].since}`
    if (pts.length < 2) return `${what}: not enough history yet.`
    const values = pts.map((p) => p.value)
    const say = shown === 'value' ? money : signedMoney
    return `${what}: from ${say(values[0]!)} to ${say(values.at(-1)!)}. Low ${say(Math.min(...values))}, high ${say(Math.max(...values))}.`
  }, [shown, valuePoints, pnlPoints, range])
  const points = shown === 'value' ? valuePoints : pnlPoints
  const change = history.data?.change
  const tone = (change?.usd ?? 0) >= 0 ? 'up' : 'down'

  const total = portfolio.data?.totals.valueUsd ?? null
  const headline = hovered ? hovered.value : shown === 'value' ? total : (change?.usd ?? null)

  return (
    <section aria-labelledby="performance-title" className="panel p-5 sm:p-7">
      <h2 id="performance-title" className="sr-only">
        Performance
      </h2>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div>
          <p className="text-sm text-caption">
            {hovered
              ? pointLabel(hovered.t, range)
              : shown === 'value'
                ? 'Total value'
                : `PnL, ${RANGE_LABEL[range].since}`}
          </p>
          <p className="num mt-1 text-[40px] leading-[1.1] font-bold tracking-[-0.03em] text-headline sm:text-[52px]">
            {headline === null ? (
              portfolio.isPending ? (
                <span className="inline-block h-12 w-64 animate-pulse rounded-[12px] bg-control align-middle" />
              ) : (
                '—'
              )
            ) : (
              <NumberFlow value={headline} format={USD} locales="en-US" />
            )}
          </p>
          {change && change.usd !== null && !hovered && (
            <p className={cn('num mt-1.5 text-[15px] font-medium', tone === 'up' ? 'text-up' : 'text-down')}>
              {signedMoney(change.usd)}
              {change.pct !== null && ` (${signedPercent(change.pct)})`}
              <span className="font-normal text-caption"> {RANGE_LABEL[range].since}</span>
            </p>
          )}
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <p className="text-sm text-caption">Open PnL</p>
          <p
            className={cn(
              'num text-[22px] font-semibold',
              (portfolio.data?.totals.pnlUsd ?? 0) >= 0 ? 'text-up' : 'text-down',
            )}
          >
            {portfolio.data ? signedMoney(portfolio.data.totals.pnlUsd) : '—'}
          </p>
        </div>
      </div>

      <ValueChart
        points={points}
        tone={tone}
        onHover={setHovered}
        label={summary}
        className="mt-5 h-[220px] sm:h-[260px]"
      />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Chart range"
          size="sm"
          options={HISTORY_RANGES.map((r) => ({ value: r, label: RANGE_LABEL[r].tab }))}
          value={range}
          onChange={(value) => setRange(value as HistoryRange)}
        />
        <div className="flex items-center gap-3">
          {shortValue && metric === 'value' && (
            <p className="text-[13px] text-dim">Value history fills in as Sōba records it</p>
          )}
          <SegmentedControl
            label="Chart shows"
            size="sm"
            options={[
              { value: 'value', label: 'Value' },
              { value: 'pnl', label: 'PnL' },
            ]}
            value={shown}
            onChange={(value) => setMetric(value as Metric)}
          />
        </div>
      </div>
    </section>
  )
}
