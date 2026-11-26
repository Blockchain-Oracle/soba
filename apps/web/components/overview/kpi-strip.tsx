'use client'

import type { Portfolio } from '@soba/core'
import type { ReactNode } from 'react'
import { Change, ChangePill, Money } from '@/components/kit/money'
import { Card } from '@/components/ui/card'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { sumKnown } from '@/lib/format'
import { type Source, useHistory, usePortfolio } from '@/lib/queries'
import { cn } from '@/lib/utils'

function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-3.5 sm:px-5">
      <dt className="truncate text-xs text-muted-ink">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-1.5">
        <span className="truncate text-xl font-semibold tracking-[-0.02em] text-ink">{value}</span>
      </dd>
      {sub && <dd className="mt-0.5 truncate text-xs">{sub}</dd>}
    </div>
  )
}

/** Under the positions count: bets and waiting orders when there are any ("2 bets · 4 orders"). */
function besidePositions(p: Portfolio): string {
  const orders = p.connections.reduce((n, c) => n + (c.orders?.length ?? 0), 0)
  const parts = [
    p.totals.predictions > 0 && `${p.totals.predictions} bet${p.totals.predictions === 1 ? '' : 's'}`,
    orders > 0 && `${orders} order${orders === 1 ? '' : 's'} waiting`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : 'Open now'
}

/** Zentra's KPI strip: the numbers that matter in one card, each with its change. */
export function KpiStrip({ source }: { source: Source }) {
  const portfolio = usePortfolio(source)
  const day = useHistory(source, '1d')
  const p = portfolio.data
  if (!p) {
    return (
      <Card padded={false}>
        <Loading label="Loading your numbers" className="grid grid-cols-2 gap-4 p-5 md:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </Loading>
      </Card>
    )
  }
  const free = sumKnown(p.connections.map((c) => c.freeUsd))
  const troubled = p.connections.filter((c) => c.health === 'error' || c.health === 'stale').length
  const change = day.data?.change
  return (
    // Columns follow the card's own width (it shares the row with the rail on
    // laptops): two, three, or all six in one row once each has room for its label.
    <Card padded={false} className="@container">
      <dl
        className={cn(
          'grid grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-6',
          '[&>div]:border-hairline @max-2xl:[&>div:nth-child(odd)]:border-r @max-2xl:[&>div:nth-child(-n+4)]:border-b',
          '@2xl:@max-4xl:[&>div:not(:nth-child(3n))]:border-r @2xl:@max-4xl:[&>div:nth-child(-n+3)]:border-b @4xl:[&>div:not(:last-child)]:border-r',
        )}
      >
        <Kpi
          label="Total value"
          value={<Money value={p.totals.valueUsd} compact />}
          sub={<ChangePill value={change?.pct ?? null} size="xs" />}
        />
        <Kpi
          label="Last 24 hours"
          value={<Change value={change?.usd ?? null} kind="usd" compact />}
          sub={<span className="text-muted-ink">Change in value</span>}
        />
        <Kpi
          label="Open PnL"
          value={<Money value={p.totals.pnlUsd} signed tone compact />}
          sub={<span className="text-muted-ink">Unrealised</span>}
        />
        <Kpi
          label="Free to trade"
          value={<Money value={free} compact />}
          sub={<span className="text-muted-ink">Ready to use</span>}
        />
        <Kpi
          label="Positions"
          value={<span className="num">{p.totals.positions}</span>}
          sub={<span className="text-muted-ink">{besidePositions(p)}</span>}
        />
        <Kpi
          label="Apps"
          value={<span className="num">{p.totals.apps}</span>}
          sub={
            troubled ? (
              <span className="text-warn">{troubled} need a look</span>
            ) : (
              <span className="text-up">All working</span>
            )
          }
        />
      </dl>
    </Card>
  )
}
