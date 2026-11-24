'use client'

/**
 * Activity timeline, adapted from "Activity Timeline" by @olewandowski1 (21st.dev):
 * the same day markers, rail and badge-on-avatar structure, with venue logos
 * instead of people and done/failed badges from Sōba's own activity log.
 */

import { modeLabelFor, VENUES, type VenueId } from '@soba/core'
import { useQuery } from '@tanstack/react-query'
import { Check, ScrollText, X } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { pillClasses } from '@/components/ui/command-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Marker, MarkerContent } from '@/components/ui/timeline-3-utils/marker'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'

interface ActivityDto {
  id: string
  venue: VenueId | null
  mode: 'live' | 'test' | null
  kind: string
  status: 'done' | 'failed'
  summary: string
  createdAt: string
}

const ORDER_KINDS = new Set(['close', 'margin', 'stop', 'clearStop'])
type Filter = 'all' | 'orders' | 'connections'

function dayLabel(date: Date): string {
  const today = new Date()
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((startOf(today) - startOf(date)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
}

export function ActivityPage() {
  const [filter, setFilter] = useState<Filter>('all')
  const activity = useQuery({
    queryKey: ['activity'],
    queryFn: () => api<{ activity: ActivityDto[] }>('/api/activity').then((r) => r.activity),
    refetchInterval: 10_000,
  })

  const groups = useMemo(() => {
    const items = (activity.data ?? []).filter((a) =>
      filter === 'all' ? true : filter === 'orders' ? ORDER_KINDS.has(a.kind) : !ORDER_KINDS.has(a.kind),
    )
    const byDay = new Map<string, ActivityDto[]>()
    for (const item of items) {
      const label = dayLabel(new Date(item.createdAt))
      byDay.set(label, [...(byDay.get(label) ?? []), item])
    }
    return [...byDay.entries()]
  }, [activity.data, filter])

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-5">
        <p className="eyebrow">Activity</p>
        <h1 className="display max-w-[900px] text-[30px] sm:text-[52px]">
          Everything Sōba did.{' '}
          <span className="dim">Orders, stops and connections, with each venue’s own answer.</span>
        </h1>
      </div>

      <SegmentedControl
        label="Show"
        value={filter}
        onChange={(v) => setFilter(v as Filter)}
        options={[
          { value: 'all', label: 'All' },
          { value: 'orders', label: 'Orders' },
          { value: 'connections', label: 'Connections' },
        ]}
      />

      {activity.isPending ? (
        <div className="flex max-w-[760px] flex-col gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse bg-band/50" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="flex max-w-[760px] flex-col items-start gap-5 border border-dashed border-edge p-8">
          <ScrollText aria-hidden className="size-6 text-caption" />
          <div>
            <p className="text-[20px] tracking-[-0.03em] text-headline">
              {filter === 'all' ? 'Nothing yet.' : `No ${filter} yet.`}
            </p>
            <p className="mt-1 text-[15px] text-caption">
              Every order you confirm on the glasses and every app you connect shows up here.
            </p>
          </div>
          <Link href="/app/connections" className={pillClasses('secondary', 'sm')}>
            Connect an app
          </Link>
        </div>
      ) : (
        <div className="flex max-w-[760px] flex-col gap-8">
          {groups.map(([label, events]) => (
            <div key={label} className="flex flex-col gap-5">
              <Marker variant="separator" className="text-caption before:bg-edge after:bg-edge">
                <MarkerContent className="font-mono text-[11px] font-medium">{label}</MarkerContent>
              </Marker>
              <ol className="relative flex flex-col gap-5">
                <span className="absolute top-4 bottom-4 left-[18px] w-px bg-edge" aria-hidden />
                {events.map((event) => {
                  const logo = event.venue ? VENUE_LOGOS[event.venue] : undefined
                  const venue = event.venue ? VENUES[event.venue] : null
                  const ok = event.status === 'done'
                  return (
                    <li key={event.id} className="relative flex items-center gap-4">
                      <span className="relative shrink-0">
                        <Avatar className="size-9 rounded-[8px] border border-edge bg-panel">
                          {logo && <AvatarImage src={logo} alt="" />}
                          <AvatarFallback className="rounded-[8px] bg-band text-[12px]">
                            {venue?.name.charAt(0) ?? 'S'}
                          </AvatarFallback>
                        </Avatar>
                        <span
                          className={cn(
                            'absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full border border-canvas',
                            ok ? 'bg-command text-on-command' : 'bg-down text-white',
                          )}
                        >
                          {ok ? (
                            <Check aria-hidden className="size-2.5" />
                          ) : (
                            <X aria-hidden className="size-2.5" />
                          )}
                          <span className="sr-only">{ok ? 'Done' : 'Failed'}</span>
                        </span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={cn('text-[15px]', ok ? 'text-headline' : 'text-down')}>
                          {event.summary}
                        </p>
                        {venue && event.mode && (
                          <p className="text-[13px] text-caption">
                            {venue.name} · {modeLabelFor(event.venue!, event.mode)}
                          </p>
                        )}
                      </div>
                      <time
                        dateTime={event.createdAt}
                        className="shrink-0 font-mono text-[12px] text-caption tabular-nums"
                      >
                        {new Date(event.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </li>
                  )
                })}
              </ol>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
