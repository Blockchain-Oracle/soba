'use client'

import { GLYPH, type GlassView } from '@soba/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'
import { useLive } from '@/components/app/live'
import { ActionSizes } from '@/components/glasses/action-sizes'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { VoiceSettings } from '@/components/glasses/voice-settings'
import { buttonClasses, CommandButton } from '@/components/ui/command-button'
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

const GESTURES = [
  { gesture: `Swipe ${GLYPH.up}${GLYPH.down}`, does: 'Move between cards' },
  { gesture: 'Tap', does: 'Open a card’s actions, then confirm the read-back' },
  { gesture: 'Double-tap', does: 'Go back or cancel (on the first card: close Sōba)' },
  { gesture: 'Hold', does: 'Talk: ask, act or set an alert. Let go to see the answer' },
  {
    gesture: 'Tap, then hold',
    does: 'The menu: back to session, speak a command, mute alerts, switch Live / Practice, refresh, unlink',
  },
]

/** Glasses (§R8, J6): what your lens shows now, every linked pair, and how to drive it. */
export function GlassesPage() {
  const live = useLive()
  const glasses = useGlassesList()
  const online = live.presence === 'online'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-heading text-headline">Glasses</h1>
          <p className="text-support mt-1 text-caption">
            What your G2 shows, and every pair linked to your account.
          </p>
        </div>
        <Link href={ROUTES.link} className={buttonClasses('secondary', 'sm')}>
          Link another pair
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-5">
          <section aria-label="Your lens" className="panel p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-caption">
              <span
                aria-hidden
                className={cn('size-2 rounded-full', online ? 'animate-pulse bg-status' : 'bg-dim')}
              />
              {online ? 'On now: this is your lens, live' : 'Off right now'}
            </div>
            <GlassesDisplay
              view={online ? live.view : OFF_VIEW}
              pose="lens"
              flatSwitch
              stageClassName="aspect-[16/9] rounded-[16px]"
            />
          </section>
          <VoiceSettings />
          <ActionSizes />
        </div>

        <div className="flex flex-col gap-5">
          <section aria-labelledby="pairs" className="panel p-5">
            <h2 id="pairs" className="text-[16px] font-bold text-headline">
              Linked pairs
            </h2>
            {glasses.isPending ? (
              <div className="mt-3 h-16 animate-pulse rounded-[12px] bg-control" />
            ) : (glasses.data ?? []).length === 0 ? (
              <div className="mt-2 flex flex-col gap-3">
                <p className="text-sm text-caption">
                  None yet. Open Sōba on your G2 and type the code it shows.
                </p>
                <Link href={ROUTES.link} className={buttonClasses('primary', 'sm', 'self-start')}>
                  Link your glasses
                </Link>
              </div>
            ) : (
              <ul className="mt-2">
                {glasses.data?.map((pair, i) => (
                  <PairRow key={pair.id} pair={pair} index={i} />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="gestures" className="panel p-5">
            <h2 id="gestures" className="text-[16px] font-bold text-headline">
              On the glasses
            </h2>
            <dl className="mt-2">
              {GESTURES.map((g) => (
                <div key={g.gesture} className="flex gap-4 border-b border-edge py-2.5 last:border-b-0">
                  <dt className="w-28 shrink-0 text-sm font-medium text-headline">{g.gesture}</dt>
                  <dd className="text-sm text-caption">{g.does}</dd>
                </div>
              ))}
            </dl>
          </section>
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
    <li className="border-b border-edge py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[15px] font-medium text-headline">
            <span aria-hidden className={cn('size-2 rounded-full', pair.online ? 'bg-status' : 'bg-dim')} />
            {pair.label}
            {index > 0 ? ` (${index + 1})` : ''}
          </p>
          <p className="text-[13px] text-caption">
            {pair.online ? 'On now' : `Last seen ${ago(pair.lastSeenAt)}`} · linked{' '}
            {new Date(pair.linkedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
          </p>
        </div>
        {!confirming && (
          <button
            ref={focus.trigger}
            type="button"
            onClick={() => setConfirming(true)}
            className="-mr-2 inline-flex min-h-11 items-center rounded-[8px] px-2 text-[13px] font-medium text-caption hover:bg-control hover:text-down"
          >
            Unlink<span className="sr-only"> {pair.label}</span>
          </button>
        )}
      </div>
      {confirming && (
        <fieldset
          aria-labelledby={`unlink-${pair.id}`}
          className="m-0 mt-2 flex min-w-0 flex-col gap-3 border-0 rounded-[12px] bg-down-soft p-3"
        >
          <p id={`unlink-${pair.id}`} className="text-[13px] text-body">
            Unlink this pair? It goes back to showing a code; your apps stay connected.
          </p>
          <div className="flex gap-2">
            <CommandButton
              ref={focus.confirm}
              size="sm"
              onClick={() => unlink.mutate()}
              disabled={unlink.isPending}
              className="bg-down text-on-down hover:bg-down/90"
            >
              {unlink.isPending ? 'Unlinking…' : 'Unlink'}
            </CommandButton>
            <CommandButton size="sm" variant="secondary" onClick={() => setConfirming(false)}>
              Keep linked
            </CommandButton>
          </div>
        </fieldset>
      )}
    </li>
  )
}
