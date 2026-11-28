'use client'

import type { GlassView } from '@soba/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'
import { useLive } from '@/components/app/live'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { InlineAlert } from '@/components/ui/inline-alert'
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

/**
 * Settings → Glasses (§R8, J6): your G2 as it is now, the pairs linked to this
 * account, and the gestures. What one tap does lives in Settings → Trading.
 */
export function GlassesSettings() {
  const live = useLive()
  const glasses = useGlassesList()
  const online = live.presence === 'online'
  const linked = (glasses.data ?? []).length > 0

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Card aria-label="Your lens" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
            <StatusDot tone={online ? 'live' : 'off'} pulse={online} />
            {online ? 'Your glasses are on' : linked ? 'Your glasses are off' : 'No glasses linked yet'}
          </span>
          <Link href={ROUTES.link} className={buttonClasses(linked ? 'secondary' : 'primary', 'sm')}>
            {linked ? 'Link another pair' : 'Link your glasses'}
          </Link>
        </div>
        <GlassesDisplay
          view={online ? live.view : OFF_VIEW}
          pose="lens"
          flatSwitch
          stageClassName="aspect-[16/9] rounded-lg"
        />
        <p className="text-xs text-muted-ink">
          Swipe to move · Tap to act · Double-tap: back · Hold the temple to talk
        </p>
      </Card>

      <Card aria-labelledby="pairs">
        <CardHeader id="pairs" title="Linked pairs" className="mb-2" />
        {glasses.isPending ? (
          <Skeleton className="h-14" />
        ) : glasses.isError ? (
          <InlineAlert tone="error">Your glasses didn’t load. Refresh to try again.</InlineAlert>
        ) : !linked ? (
          <p className="text-sm text-muted-ink">
            None yet. Open Sōba on your G2 and type the code it shows.{' '}
            <Link href={ROUTES.get} className="text-accent-ink hover:underline">
              Not on your G2 yet?
            </Link>
          </p>
        ) : (
          <ul>
            {glasses.data?.map((pair, i) => (
              <PairRow key={pair.id} pair={pair} index={i} />
            ))}
          </ul>
        )}
      </Card>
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
