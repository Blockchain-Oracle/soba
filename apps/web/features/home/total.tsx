'use client'

import { Plus } from 'lucide-react'
import { WorldPill } from '@/components/kit/app-mark'
import { LiveNumber } from '@/components/kit/live-number'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { signedPercent } from '@/lib/format'
import { useHistory, usePortfolio } from '@/lib/queries'
import { cn } from '@/lib/utils'

/**
 * The one number that matters first: everything you hold, across every app,
 * and how it moved. A single line under it, nothing else (Wealthsimple's Home).
 */
export function Total() {
  const portfolio = usePortfolio('me')
  const openConnect = useConnectDialog()
  const day = useHistory('me', '1d')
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
  // Profit over the day, not the change in value: a deposit isn't a gain.
  const change = day.data?.change.usd ?? null
  const pct = day.data?.change.pct ?? null

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-ink">
          Total across {p.totals.apps === 1 ? '1 app' : `${p.totals.apps} apps`}
        </span>
        <WorldPill mode={p.mode} />
      </div>
      <LiveNumber
        value={now}
        checking={p.connections.some((c) => c.health === 'connecting')}
        className="text-5xl font-semibold tracking-tight text-ink max-sm:text-4xl"
      />
      <p className="flex items-center gap-1.5 text-sm">
        {change === null ? (
          <span className="text-muted-ink">Your change shows once there is a day of history.</span>
        ) : (
          <>
            <span className={cn('num font-medium', change >= 0 ? 'text-up' : 'text-down')}>
              <LiveNumber value={change} signed />
              {pct !== null ? ` (${signedPercent(pct)})` : ''}
            </span>
            <span className="text-muted-ink">in the last 24 hours</span>
          </>
        )}
      </p>
    </div>
  )
}
