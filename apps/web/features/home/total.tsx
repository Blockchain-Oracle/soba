'use client'

import type { HistoryRange, PortfolioConnection } from '@soba/core'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { type ChartPoint, ValueChart } from '@/components/dashboard/value-chart'
import { AppMark, WorldPill } from '@/components/kit/app-mark'
import { LiveNumber } from '@/components/kit/live-number'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { money, signedPercent } from '@/lib/format'
import { useHistory, usePortfolio } from '@/lib/queries'
import { cn } from '@/lib/utils'

const RANGES: Record<HistoryRange, { tab: string; since: string }> = {
  '1d': { tab: '1D', since: 'in the last 24 hours' },
  '1w': { tab: '1W', since: 'in the last week' },
  '1m': { tab: '1M', since: 'in the last month' },
  all: { tab: 'All', since: 'since Sōba started reading' },
}
const RANGE_KEYS = Object.keys(RANGES) as HistoryRange[]

type View = 'value' | 'allocation'

/** "14:05" over a day, "Nov 27, 14:00" over a week, "Nov 3" beyond: the point under the pointer. */
function when(t: number, range: HistoryRange): string {
  const d = new Date(t)
  if (range === '1d') return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return range === '1w'
    ? `${day}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
    : day
}

/**
 * The one number that matters first: everything you hold, across every app,
 * how it moved over the range you pick, and (one toggle away) how it splits
 * between your apps.
 */
export function Total() {
  const portfolio = usePortfolio('me')
  const openConnect = useConnectDialog()
  const [range, setRange] = useState<HistoryRange>('1d')
  const [view, setView] = useState<View>('value')
  const [hovered, setHovered] = useState<ChartPoint | null>(null)
  const history = useHistory('me', range)
  const h = history.data
  const points = useMemo<ChartPoint[]>(
    () =>
      h
        ? h.t.flatMap((t, i) => {
            const value = h.value[i]
            return typeof value === 'number' ? [{ t, value }] : []
          })
        : [],
    [h],
  )
  const p = portfolio.data
  if (!p) return <Skeleton className="h-20 w-72" />

  // Nothing connected in this world: say so, with the one way forward (not a dash).
  if (p.totals.apps === 0)
    return (
      <div className="flex flex-col items-start gap-3">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-ink">Total</span>
          <WorldPill mode={p.mode} />
        </div>
        <p className="text-2xl font-semibold tracking-tight text-ink">
          Nothing connected in {p.mode === 'test' ? 'Practice' : 'Real'} yet
        </p>
        <Button onClick={() => openConnect()}>
          <Plus className="size-4" aria-hidden />
          Connect an app
        </Button>
      </div>
    )

  const now = p.totals.valueUsd
  // Profit over the range, not the change in value: a deposit isn't a gain.
  const change = h?.change.usd ?? null
  const pct = h?.change.pct ?? null
  const tone = (change ?? 0) >= 0 ? 'up' : 'down'
  const quiet = history.isSuccess && points.length < 2

  return (
    <section aria-labelledby="total-title" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span id="total-title" className="text-sm text-muted-ink">
            Total across {p.totals.apps === 1 ? '1 app' : `${p.totals.apps} apps`}
          </span>
          <WorldPill mode={p.mode} />
        </div>
        <SegmentedControl
          label="Show"
          size="sm"
          options={[
            { value: 'value', label: 'Value' },
            { value: 'allocation', label: 'Allocation' },
          ]}
          value={view}
          onChange={(v) => {
            setHovered(null)
            setView(v as View)
          }}
        />
      </div>
      <LiveNumber
        value={hovered?.value ?? now}
        checking={p.connections.some((c) => c.health === 'connecting')}
        className="text-5xl font-semibold tracking-tight text-ink max-sm:text-4xl"
      />
      <p className="flex min-h-5 items-center gap-1.5 text-sm">
        {hovered ? (
          <span className="num text-muted-ink">{when(hovered.t, range)}</span>
        ) : change === null ? (
          <span className="text-muted-ink">Your change shows once there is a day of history.</span>
        ) : (
          <>
            <span className={cn('num font-medium', change >= 0 ? 'text-up' : 'text-down')}>
              <LiveNumber value={change} signed />
              {pct !== null ? ` (${signedPercent(pct)})` : ''}
            </span>
            <span className="text-muted-ink">{RANGES[range].since}</span>
          </>
        )}
      </p>

      {view === 'value' ? (
        <>
          {history.isPending ? (
            <Skeleton className="mt-2 h-[160px] w-full rounded-lg sm:h-[200px]" />
          ) : history.isError || quiet ? (
            <div className="mt-2 flex h-[160px] flex-col items-center justify-center gap-1 rounded-lg bg-raised text-center sm:h-[200px]">
              <p className="text-md font-medium text-ink">
                {history.isError ? 'Your history isn’t loading right now' : 'Your chart starts soon'}
              </p>
              <p className="text-sm text-muted-ink">
                {history.isError
                  ? 'Try again in a moment'
                  : range === 'all'
                    ? 'Sōba draws it from what it reads each hour'
                    : 'Pick a longer range, or check back in an hour'}
              </p>
            </div>
          ) : (
            <ValueChart
              points={points}
              tone={tone}
              onHover={setHovered}
              label={`Your total ${RANGES[range].since}${change !== null ? `, ${change >= 0 ? 'up' : 'down'} ${money(Math.abs(change))}` : ''}`}
              className="mt-2 h-[160px] sm:h-[200px]"
            />
          )}
          <SegmentedControl
            label="Range"
            size="sm"
            className="self-start"
            options={RANGE_KEYS.map((r) => ({ value: r, label: RANGES[r].tab }))}
            value={range}
            onChange={(v) => {
              setHovered(null)
              setRange(v as HistoryRange)
            }}
          />
        </>
      ) : (
        <Allocation connections={p.connections} />
      )}
    </section>
  )
}

/**
 * How the total splits between apps, largest first: each app's mark, its value
 * and share, and a bar for the share (one quiet colour; the words carry it).
 */
function Allocation({ connections }: { connections: PortfolioConnection[] }) {
  const rows = connections
    .filter((c) => (c.valueUsd ?? 0) > 0)
    .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
  const total = rows.reduce((sum, c) => sum + (c.valueUsd ?? 0), 0)
  if (!rows.length || total <= 0)
    return (
      <p className="mt-2 rounded-lg bg-raised px-4 py-6 text-sm text-muted-ink">Nothing held yet to split.</p>
    )
  return (
    <ul className="mt-2 flex flex-col gap-3" aria-label="Your total by app">
      {rows.map((c) => {
        const share = (c.valueUsd ?? 0) / total
        return (
          <li key={c.connectionId} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <AppMark venue={c.venue} size="sm" />
              <span className="num shrink-0 text-sm">
                <span className="font-medium text-ink">{money(c.valueUsd ?? 0)}</span>
                <span className="text-muted-ink"> · {(share * 100).toFixed(share < 0.1 ? 1 : 0)}%</span>
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-control">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.max(share * 100, 1)}%` }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
