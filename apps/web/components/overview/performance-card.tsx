'use client'

import NumberFlow from '@number-flow/react'
import { HISTORY_RANGES, type HistoryRange, type PortfolioHistory } from '@soba/core'
import { useMemo, useState } from 'react'
import { type ChartPoint, ValueChart } from '@/components/dashboard/value-chart'
import { usePrivacy } from '@/components/kit/privacy'
import { Card } from '@/components/ui/card'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { money, signedMoney, signedPercent } from '@/lib/format'
import { type Source, useHistory, usePortfolio } from '@/lib/queries'
import { cn } from '@/lib/utils'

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
 * Performance (Zentra's market chart): what everything is worth, how it moved
 * over the range, and the line. Scrubbing shows that moment in the headline.
 */
export function PerformanceCard({ source }: { source: Source }) {
  const [range, setRange] = useState<HistoryRange>('1d')
  const [metric, setMetric] = useState<Metric>('value')
  const [hovered, setHovered] = useState<ChartPoint | null>(null)
  const { hidden } = usePrivacy()
  const portfolio = usePortfolio(source)
  const history = useHistory(source, range)

  const valuePoints = useMemo(() => series(history.data, 'value'), [history.data])
  const pnlPoints = useMemo(() => series(history.data, 'pnl'), [history.data])
  // Value history builds as Sōba records it; until there's a line, show PnL (which venues provide).
  const shortValue = valuePoints.length < 2 && pnlPoints.length >= 2
  const shown: Metric = metric === 'value' && shortValue ? 'pnl' : metric
  const points = shown === 'value' ? valuePoints : pnlPoints
  const change = history.data?.change
  const tone = (change?.usd ?? 0) >= 0 ? 'up' : 'down'
  const summary = useMemo(() => {
    const what = `${shown === 'value' ? 'Total value' : 'PnL'}, ${RANGE_LABEL[range].since}`
    if (points.length < 2) return `${what}: not enough history yet.`
    const values = points.map((p) => p.value)
    const say = shown === 'value' ? money : signedMoney
    return `${what}: from ${say(values[0]!)} to ${say(values.at(-1)!)}. Low ${say(Math.min(...values))}, high ${say(Math.max(...values))}.`
  }, [shown, points, range])

  const total = portfolio.data?.totals.valueUsd ?? null
  const headline = hovered ? hovered.value : shown === 'value' ? total : (change?.usd ?? null)

  return (
    <Card aria-labelledby="performance-title">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id="performance-title" className="text-base font-semibold text-ink">
            Performance
          </h2>
          <p className="text-xs text-muted-ink">
            {hovered
              ? pointLabel(hovered.t, range)
              : shown === 'value'
                ? 'Total value'
                : `PnL, ${RANGE_LABEL[range].since}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
          <SegmentedControl
            label="Range"
            size="sm"
            options={HISTORY_RANGES.map((r) => ({ value: r, label: RANGE_LABEL[r].tab }))}
            value={range}
            onChange={(value) => setRange(value as HistoryRange)}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="num text-4xl font-semibold tracking-[-0.03em] text-ink">
          {headline === null ? (
            portfolio.isPending ? (
              <Skeleton className="inline-block h-10 w-56 align-middle" />
            ) : (
              '—'
            )
          ) : hidden ? (
            '••••'
          ) : (
            <NumberFlow value={headline} format={USD} locales="en-US" />
          )}
        </p>
        {change && change.usd !== null && !hovered && (
          <p className={cn('num text-md font-medium', tone === 'up' ? 'text-up' : 'text-down')}>
            {hidden ? '' : `${signedMoney(change.usd)} `}
            {change.pct !== null && `(${signedPercent(change.pct)})`}
            <span className="font-normal text-muted-ink"> {RANGE_LABEL[range].since}</span>
          </p>
        )}
      </div>

      <ValueChart
        points={points}
        tone={tone}
        onHover={setHovered}
        label={summary}
        className="mt-4 h-[220px] sm:h-[260px]"
      />
      {shortValue && metric === 'value' && (
        <p className="mt-2 text-xs text-muted-ink">Showing PnL: value history fills in as Sōba records it.</p>
      )}
    </Card>
  )
}
