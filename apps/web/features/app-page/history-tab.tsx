'use client'

import { History } from 'lucide-react'
import { ActivityRow } from '@/components/activity/activity-page'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { friendlyError } from '@/lib/api'
import { useActivity } from '@/lib/queries'

/** Everything that happened on this one app, newest first, in the same rows as Activity. */
export function HistoryTab({ connectionId }: { connectionId: string }) {
  const activity = useActivity('all', 30, connectionId)
  if (activity.isPending)
    return (
      <Loading label="Loading history" className="flex flex-col gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 rounded-md" />
        ))}
      </Loading>
    )
  if (activity.isError)
    return (
      <InlineAlert
        tone="error"
        title="History didn’t load"
        action={
          <Button size="sm" variant="secondary" onClick={() => activity.refetch()}>
            Try again
          </Button>
        }
      >
        {friendlyError(activity.error, 'Try again in a moment.')}
      </InlineAlert>
    )
  const items = activity.data.pages.flatMap((p) => p.activity)
  if (items.length === 0)
    return (
      <EmptyState
        icon={History}
        title="Nothing here yet"
        body="Trades, moves and alerts on this app will show here as they happen."
      />
    )
  return (
    <div className="flex flex-col">
      <ul className="divide-y divide-hairline">
        {items.map((item) => (
          <ActivityRow key={item.id} item={item} />
        ))}
      </ul>
      {activity.hasNextPage ? (
        <Button
          variant="ghost"
          size="sm"
          className="mt-3 self-center"
          disabled={activity.isFetchingNextPage}
          onClick={() => activity.fetchNextPage()}
        >
          {activity.isFetchingNextPage ? 'Loading…' : 'Show older'}
        </Button>
      ) : null}
    </div>
  )
}
