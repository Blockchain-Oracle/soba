'use client'

import { formatCents } from '@soba/glass-format'
import { Eye, Plus } from 'lucide-react'
import Link from 'next/link'
import { AssetIcon } from '@/components/kit/asset-icon'
import { ChangePill } from '@/components/kit/money'
import { buttonClasses } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Tip } from '@/components/ui/tooltip'
import { coinPrice } from '@/lib/format'
import { useWatchlist } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

/** Zentra's watchlist: what you follow without holding it, live. Alerts live in Alerts. */
export function WatchlistCard() {
  const watchlist = useWatchlist()
  const items = watchlist.data?.items ?? []
  const quotes = new Map((watchlist.data?.quotes ?? []).map((q) => [q.itemId, q]))
  return (
    <Card aria-labelledby="watchlist-title">
      <CardHeader
        id="watchlist-title"
        title="Watchlist"
        action={
          <>
            <Tip label="Add a coin or market">
              {/* Price alerts has the add search, which watches what you pick straight away. */}
              <Link
                href={`${ROUTES.shortcuts}?tab=prices`}
                aria-label="Add to watchlist"
                className={buttonClasses('ghost', 'sm', 'size-8 px-0')}
              >
                <Plus className="size-4" aria-hidden />
              </Link>
            </Tip>
            <Link
              href={`${ROUTES.shortcuts}?tab=prices`}
              className="text-xs font-medium text-accent-ink hover:underline"
            >
              Price alerts
            </Link>
          </>
        }
        className="mb-2"
      />
      {watchlist.isPending ? (
        <Loading label="Loading your watchlist" className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </Loading>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Eye}
          compact
          title="Nothing watched yet"
          body="Follow a coin or a market; your glasses tell you when it crosses a line."
          action={
            <Link href={ROUTES.markets} className={buttonClasses('secondary', 'sm')}>
              Pick coins
            </Link>
          }
        />
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-2xs text-muted-ink">
              <th className="pb-1.5 font-medium">Symbol</th>
              <th className="pb-1.5 text-right font-medium">Last</th>
              <th className="pb-1.5 text-right font-medium">24h</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const q = quotes.get(item.id)
              const name = item.kind === 'coin' ? item.symbol : item.outcome
              return (
                <tr key={item.id} className="border-t border-hairline">
                  <td className="py-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <AssetIcon symbol={name} src={item.kind === 'coin' ? undefined : item.icon} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{name}</span>
                        {item.kind === 'market' && (
                          <span className="line-clamp-2 block max-w-44 text-2xs text-muted-ink">
                            {item.title}
                          </span>
                        )}
                      </span>
                      {item.alerts.some((a) => a.firedAt === null) && (
                        <span className="size-1.5 shrink-0 rounded-full bg-accent" title="Alert set">
                          <span className="sr-only">Alert set</span>
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="num py-2 text-right text-ink">
                    {q?.price === null || q?.price === undefined
                      ? '—'
                      : item.kind === 'coin'
                        ? coinPrice(q.price)
                        : formatCents(q.price)}
                  </td>
                  <td className="py-2 text-right">
                    {item.kind === 'coin' ? (
                      <ChangePill value={q?.change24h ?? null} size="xs" />
                    ) : q?.change24h !== null && q?.change24h !== undefined ? (
                      <span
                        className={cn('num text-xs font-medium', q.change24h >= 0 ? 'text-up' : 'text-down')}
                      >
                        {q.change24h >= 0 ? '+' : '−'}
                        {Math.abs(Math.round(q.change24h * 100))}¢
                      </span>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Card>
  )
}
