'use client'

import { modeTagFor, VENUES, type VenueId } from '@soba/core'
import { Bell, BellOff, Check, ChevronDown, X } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useMemo, useState } from 'react'
import { MODE_NAME, otherMode, ShowModeButton } from '@/components/app/mode-switch'
import { buttonClasses } from '@/components/ui/command-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type { ActivityDto } from '@/lib/api'
import { type ActivityKind, useActivity, useMe, useOtherModeHasActivity } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'

function dayLabel(iso: string): string {
  const date = new Date(iso)
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((startOf(new Date()) - startOf(date)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

const KIND_LABEL: Record<string, string> = {
  close: 'Closed',
  margin: 'Margin changed',
  stop: 'Stop set',
  clearStop: 'Stop removed',
  sell: 'Sold',
  buy: 'Bought',
  fill: 'Filled',
  send: 'Sent',
  alert: 'Alert',
  call: 'Call',
  copy: 'Copied',
  connect: 'Connected',
  disconnect: 'Disconnected',
}

const KIND_NOUN: Record<ActivityKind, string> = {
  all: 'activity',
  orders: 'trades',
  alerts: 'alerts',
  connections: 'app changes',
}

const KINDS: ActivityKind[] = ['all', 'orders', 'alerts', 'connections']

/**
 * Activity (§R8): what Sōba did and saw, newest first: your trades from the
 * glasses (with the venue's receipt), fills from anywhere, and connections.
 */
export function ActivityPage() {
  const [kind, setKind] = useState<ActivityKind>('all')
  // Links can open a filter directly (an alert toast opens ?kind=alerts).
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('kind')
    if (wanted && (KINDS as string[]).includes(wanted)) setKind(wanted as ActivityKind)
  }, [])
  const activity = useActivity(kind)
  const items = useMemo(() => activity.data?.pages.flatMap((p) => p.activity) ?? [], [activity.data])
  const mode = useMe().data?.viewMode ?? 'live'
  const empty = activity.isSuccess && items.length === 0
  const elsewhere = useOtherModeHasActivity(kind, empty)
  const days = useMemo(() => {
    const byDay = new Map<string, ActivityDto[]>()
    for (const item of items) {
      const label = dayLabel(item.createdAt)
      byDay.set(label, [...(byDay.get(label) ?? []), item])
    }
    return [...byDay.entries()]
  }, [items])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-heading text-headline">Activity</h1>
          <p className="text-support mt-1 text-caption">
            Your trades, alerts and app changes, with each app’s receipt.
          </p>
        </div>
        <SegmentedControl
          label="Activity type"
          value={kind}
          onChange={(value) => setKind(value as ActivityKind)}
          options={[
            { value: 'all', label: 'All' },
            { value: 'orders', label: 'Trades' },
            { value: 'alerts', label: 'Alerts' },
            { value: 'connections', label: 'Apps' },
          ]}
        />
      </div>

      {activity.isPending ? (
        <div className="panel flex flex-col gap-3 p-5" role="status">
          <span className="sr-only">Loading activity…</span>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-[12px] bg-control" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="panel flex flex-col items-center gap-4 p-10 text-center">
          <div>
            <p className="text-[17px] font-semibold text-headline">
              {`No ${KIND_NOUN[kind]}${elsewhere.data ? ` in ${MODE_NAME[mode]}` : ''} yet`}
            </p>
            <p className="mx-auto mt-1 max-w-[420px] text-sm text-caption">
              {elsewhere.data
                ? `You have some in ${MODE_NAME[otherMode(mode)]}.`
                : 'Your trades and connected apps show up here.'}
            </p>
          </div>
          {elsewhere.data ? (
            <ShowModeButton mode={otherMode(mode)} variant="primary" />
          ) : kind !== 'all' ? (
            <button type="button" onClick={() => setKind('all')} className={buttonClasses('secondary', 'sm')}>
              Show everything
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {days.map(([day, rows]) => (
            <section key={day} aria-label={day}>
              <h2 className="mb-2 text-sm font-medium text-caption">{day}</h2>
              <ul className="panel overflow-hidden">
                {rows.map((item) => (
                  <ActivityRow key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ))}
          {activity.hasNextPage && (
            <button
              type="button"
              onClick={() => void activity.fetchNextPage()}
              disabled={activity.isFetchingNextPage}
              className="self-center rounded-[10px] px-4 py-2 text-sm font-medium text-command hover:bg-soft disabled:opacity-50"
            >
              {activity.isFetchingNextPage ? 'Loading…' : 'Show older'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function ActivityRow({ item }: { item: ActivityDto }) {
  const [open, setOpen] = useState(false)
  const venue = item.venue ? VENUES[item.venue as VenueId] : null
  const failed = item.status === 'failed'
  const muted = item.status === 'muted'
  const alert = item.kind === 'alert'
  const venueRef = typeof item.detail.venueRef === 'string' ? item.detail.venueRef : null
  // Wallet sends: the transaction on a block explorer (an https link Sōba built from the chain).
  const txUrl =
    typeof item.detail.url === 'string' && item.detail.url.startsWith('https://') ? item.detail.url : null
  const note = typeof item.detail.note === 'string' ? item.detail.note : null
  const market = typeof item.detail.market === 'string' ? item.detail.market : null
  // Sent by voice: what the wearer said, word for word, as the speech model heard it.
  const heard =
    item.detail.via === 'voice' && typeof item.detail.heard === 'string' ? item.detail.heard : null
  const time = new Date(item.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

  return (
    <li className="border-b border-edge last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5"
      >
        <span className="relative shrink-0">
          {item.venue ? (
            <Image
              src={VENUE_LOGOS[item.venue as VenueId]}
              alt=""
              width={32}
              height={32}
              className="size-8 rounded-[9px]"
            />
          ) : (
            <span className="grid size-8 place-items-center rounded-[9px] bg-control text-caption">
              {alert && <Bell className="size-4" aria-hidden />}
            </span>
          )}
          <span
            className={cn(
              'absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full ring-2 ring-panel',
              failed ? 'bg-down text-on-down' : muted ? 'bg-dim text-panel' : 'bg-command text-on-command',
            )}
          >
            {failed ? (
              <X className="size-2.5" aria-hidden />
            ) : muted ? (
              <BellOff className="size-2.5" aria-hidden />
            ) : alert ? (
              <Bell className="size-2.5" aria-hidden />
            ) : (
              <Check className="size-2.5" aria-hidden />
            )}
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn('truncate text-[15px]', failed ? 'text-down' : 'text-headline')}>
            {failed && <span className="sr-only">Failed: </span>}
            {item.summary}
          </p>
          <p className="text-[12px] text-dim">
            {KIND_LABEL[item.kind] ?? item.kind}
            {venue && item.mode ? ` · ${venue.name} ${modeTagFor(item.venue as VenueId, item.mode)}` : ''}
            {heard ? ' · by voice' : ''}
            {` · ${time}`}
          </p>
        </div>
        <ChevronDown
          className={cn('size-4 shrink-0 text-dim transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <dl className="mx-4 mb-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 rounded-[12px] bg-raised p-3 text-[13px] sm:mx-5">
          <dt className="text-caption">Result</dt>
          <dd className={failed ? 'text-down' : 'text-headline'}>
            {failed ? 'Failed' : muted ? 'Muted: kept here, not shown on the lens' : alert ? 'Shown' : 'Done'}
          </dd>
          {heard && (
            <>
              <dt className="text-caption">You said</dt>
              <dd className="text-headline">“{heard}”</dd>
            </>
          )}
          {market && (
            <>
              <dt className="text-caption">Market</dt>
              <dd className="text-headline">{market}</dd>
            </>
          )}
          {venueRef && (
            <>
              <dt className="text-caption">{venue?.name ?? 'App'} receipt</dt>
              <dd className="num truncate font-mono text-headline">{venueRef}</dd>
            </>
          )}
          {note && (
            <>
              <dt className="text-caption">Status</dt>
              <dd className="text-headline">{note}</dd>
            </>
          )}
          {txUrl && (
            <>
              <dt className="text-caption">Transaction</dt>
              <dd>
                <a
                  href={txUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="touch-target font-medium text-command hover:underline"
                >
                  View on the explorer<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </dd>
            </>
          )}
          <dt className="text-caption">When</dt>
          <dd className="text-headline">
            {new Date(item.createdAt).toLocaleString('en-GB', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </dd>
        </dl>
      )}
    </li>
  )
}
