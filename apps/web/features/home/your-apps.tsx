'use client'

import type { PortfolioConnection } from '@soba/core'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { AppMark, LoginPill } from '@/components/kit/app-mark'
import { LiveNumber } from '@/components/kit/live-number'
import { loginStatus } from '@/lib/graph'
import { appRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'

/** "3 positions · 1 bet · 4 coins": what this app holds, in plain words. */
function holds(c: PortfolioConnection): string {
  const parts: string[] = []
  const n = (count: number, one: string, many: string) =>
    count && parts.push(`${count} ${count === 1 ? one : many}`)
  n(c.positions.length, 'position', 'positions')
  n(c.predictions.length, 'bet', 'bets')
  n(c.holdings?.length ?? 0, 'coin', 'coins')
  n(c.orders?.length ?? 0, 'order waiting', 'orders waiting')
  return parts.join(' · ') || 'Nothing open'
}

/**
 * Every connected app as one big row, largest first: its real logo and name,
 * what it holds, its value, and, when it can't trade, the reason with its fix.
 * The whole row opens that app's own page.
 */
export function YourApps({ connections }: { connections: PortfolioConnection[] }) {
  const apps = [...connections].sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
  return (
    <ul className="flex flex-col gap-2">
      {apps.map((c) => {
        const blocked = loginStatus(c)
        return (
          <li key={c.connectionId} className="relative">
            <Link
              href={appRoute(c.venue)}
              className={cn(
                'group flex items-center gap-4 rounded-lg bg-surface px-4 py-3.5 shadow-sm transition-colors hover:bg-raised',
                'max-sm:flex-wrap',
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <AppMark venue={c.venue} sub={holds(c)} />
                {blocked ? (
                  <LoginPill condition={blocked} compact className="ml-12 max-sm:ml-0" />
                ) : c.money?.short ? (
                  // Money isn't where it trades ("all on spot"): its page says where, and the fix.
                  <span className="ml-12 inline-flex w-fit items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-medium text-ink max-sm:ml-0">
                    <span className="size-1.5 rounded-full bg-warn" aria-hidden />
                    {c.money.short}
                  </span>
                ) : null}
              </span>
              <span className="flex flex-col items-end gap-0.5">
                <LiveNumber
                  value={c.valueUsd}
                  checking={c.health === 'connecting'}
                  className="text-md font-semibold text-ink"
                />
                {c.pnlUsd ? (
                  <span className={cn('num text-xs', c.pnlUsd >= 0 ? 'text-up' : 'text-down')}>
                    <LiveNumber value={c.pnlUsd} signed /> open
                  </span>
                ) : null}
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-faint group-hover:text-ink max-sm:hidden"
                aria-hidden
              />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
