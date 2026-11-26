'use client'

import type { GlassView } from '@soba/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'
import { useLive } from '@/components/app/live'
import { ActionSizes } from '@/components/glasses/action-sizes'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { TryLens } from '@/components/glasses/try-lens'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusDot } from '@/components/ui/status-dot'
import { api, type GlassesDto } from '@/lib/api'
import { ago } from '@/lib/format'
import { keys, useGlassesList } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { useConfirmFocus } from '@/lib/use-confirm-focus'
import { cn } from '@/lib/utils'

const OFF_VIEW: GlassView = {
  headerLeft: 'Soba',
  headerRight: '',
  body: [
    { text: 'Your glasses are off', tone: 'bright' },
    { text: 'Open Soba on them to see', tone: 'normal' },
    { text: 'exactly what they show', tone: 'normal' },
  ],
  hint: '',
  freshness: 'live',
}

/** What to say: questions the demo account answers through Sōba's real Ask. */
const PHRASES = ['How’s my PnL?', 'What’s my biggest position?', 'What’s ETH at?']

/**
 * Glasses (§R8, J6): the lens first. Live shows your G2 as it is now; Try it
 * runs the glasses' own navigator on the demo account, so swiping, tapping,
 * the read-back and voice can be felt before (or without) a pair. Beside it,
 * the linked pairs and what one tap does.
 */
export function GlassesPage() {
  const live = useLive()
  const glasses = useGlassesList()
  const online = live.presence === 'online'
  const linked = (glasses.data ?? []).length > 0
  const [view, setView] = useState<'live' | 'try' | null>(null)
  const shown = view ?? (online ? 'live' : 'try')

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Glasses</h1>
          <p className="mt-1 text-md text-muted-ink">Your Even G2: what it shows, and what a tap does.</p>
        </div>
        <Link href={ROUTES.link} className={buttonClasses(linked ? 'secondary' : 'primary', 'sm')}>
          {linked ? 'Link another pair' : 'Link your glasses'}
        </Link>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card aria-label="Your lens" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              size="sm"
              label="Show"
              value={shown}
              onChange={(v) => setView(v as 'live' | 'try')}
              options={[
                { value: 'live', label: 'Live' },
                { value: 'try', label: 'Try it' },
              ]}
            />
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-ink">
              <StatusDot tone={online ? 'live' : 'off'} pulse={online} />
              {online ? 'Your glasses are on' : linked ? 'Your glasses are off' : 'No glasses linked yet'}
            </span>
          </div>
          {shown === 'live' ? (
            <GlassesDisplay
              view={online ? live.view : OFF_VIEW}
              pose="lens"
              flatSwitch
              stageClassName="aspect-[16/9] rounded-lg"
            />
          ) : (
            <TryLens phrases={PHRASES} />
          )}
          <p className="text-xs text-muted-ink">
            Swipe to move · Tap to act · Double-tap: back · Hold the temple to talk
          </p>
        </Card>

        <div className="flex flex-col gap-5">
          <Card aria-labelledby="pairs">
            <CardHeader id="pairs" title="Linked pairs" className="mb-2" />
            {glasses.isPending ? (
              <Skeleton className="h-14" />
            ) : !linked ? (
              <p className="text-sm text-muted-ink">
                None yet. Open Sōba on your G2 and type the code it shows.
              </p>
            ) : (
              <ul>
                {glasses.data?.map((pair, i) => (
                  <PairRow key={pair.id} pair={pair} index={i} />
                ))}
              </ul>
            )}
          </Card>
          <ActionSizes />
        </div>
      </div>
    </div>
  )
}

function PairRow({ pair, index }: { pair: GlassesDto; index: number }) {
  const client = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const focus = useConfirmFocus(confirming)
  const unlink = useMutation({
    mutationFn: () => api(`/api/glasses/${pair.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirming(false)
      void client.invalidateQueries({ queryKey: keys.glasses })
    },
  })
  return (
    <li className="border-b border-hairline py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-base font-medium text-ink">
            <span
              aria-hidden
              className={cn('size-2 rounded-full', pair.online ? 'bg-status' : 'bg-muted-ink')}
            />
            {pair.label}
            {index > 0 ? ` (${index + 1})` : ''}
          </p>
          <p className="text-sm text-muted-ink">
            {pair.online ? 'On now' : `Last seen ${ago(pair.lastSeenAt)}`} · linked{' '}
            {new Date(pair.linkedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
          </p>
        </div>
        {!confirming && (
          <Button
            ref={focus.trigger}
            variant="ghost-danger"
            size="sm"
            onClick={() => setConfirming(true)}
            className="-mr-2"
          >
            Unlink<span className="sr-only"> {pair.label}</span>
          </Button>
        )}
      </div>
      {confirming && (
        <fieldset
          aria-labelledby={`unlink-${pair.id}`}
          className="m-0 mt-2 flex min-w-0 flex-col gap-3 border-0 rounded-md bg-down-soft p-3"
        >
          <p id={`unlink-${pair.id}`} className="text-sm text-body">
            Unlink this pair? It goes back to showing a code; your apps stay connected.
          </p>
          <div className="flex gap-2">
            <Button
              ref={focus.confirm}
              size="sm"
              onClick={() => unlink.mutate()}
              disabled={unlink.isPending}
              className="bg-down text-on-down hover:bg-down/90"
            >
              {unlink.isPending ? 'Unlinking…' : 'Unlink'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
              Keep linked
            </Button>
          </div>
        </fieldset>
      )}
    </li>
  )
}
