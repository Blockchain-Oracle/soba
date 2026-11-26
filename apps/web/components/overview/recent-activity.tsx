'use client'

import { VENUES, type VenueId } from '@soba/core'
import { History } from 'lucide-react'
import Link from 'next/link'
import { VenueLogo } from '@/components/kit/asset-icon'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { activityBadge, KIND_LABEL } from '@/lib/activity'
import { ago, splitSummary } from '@/lib/format'
import { useActivity } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

/** The latest things Sōba did or saw (Zentra's transactions), with the way to all of them. */
export function RecentActivity({ limit = 6 }: { limit?: number }) {
  const activity = useActivity('all', limit)
  const items = activity.data?.pages[0]?.activity ?? []
  return (
    <Card aria-labelledby="recent-title">
      <CardHeader
        id="recent-title"
        title="Recent activity"
        action={
          <Link href={ROUTES.activity} className="text-xs font-medium text-accent-ink hover:underline">
            See all
          </Link>
        }
        className="mb-2"
      />
      {activity.isPending ? (
        <Loading label="Loading activity" className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </Loading>
      ) : items.length === 0 ? (
        <EmptyState
          icon={History}
          compact
          title="Nothing yet"
          body="Trades, alerts and app changes show up here."
        />
      ) : (
        <ul>
          {items.map((a) => {
            const badge = activityBadge(a.status)
            // The headline on one line; a fill's value or a market's name joins the line under it.
            const [headline, tail] = splitSummary(a.summary)
            return (
              <li
                key={a.id}
                className="flex items-center gap-3 border-t border-hairline py-2.5 first:border-0"
              >
                {a.venue ? (
                  <VenueLogo venue={a.venue as VenueId} size="md" />
                ) : (
                  <span aria-hidden className="size-7 shrink-0 rounded-sm bg-control" />
                )}
                <div className="min-w-0 flex-1">
                  <p className={cn('truncate text-sm', a.status === 'failed' ? 'text-down' : 'text-ink')}>
                    {headline}
                  </p>
                  <p className="truncate text-2xs text-muted-ink">
                    {KIND_LABEL[a.kind] ?? a.kind}
                    {a.venue ? ` · ${VENUES[a.venue as VenueId].name}` : ''} · {ago(a.createdAt)}
                    {tail ? ` · ${tail}` : ''}
                  </p>
                </div>
                <Badge tone={badge.tone} size="xs">
                  {badge.label}
                </Badge>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
