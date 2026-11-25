'use client'

import { type GlassView, VENUES, type VenueId } from '@soba/core'
import { cardView } from '@soba/glass-format'
import { Check, ChevronRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useLive } from '@/components/app/live'
import { MODE_NAME, otherMode, ShowModeButton } from '@/components/app/mode-switch'
import { STORY_LABEL } from '@/components/landing/demo-feed'
import { Lens } from '@/components/lens/lens'
import { LensControls } from '@/components/lens/lens-controls'
import { buttonClasses } from '@/components/ui/command-button'
import { ago } from '@/lib/format'
import { useActivity, useConnections, useGlassesList, useMe } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { useLensRotation } from '@/lib/use-lens-rotation'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'

const OFF_VIEW: GlassView = {
  headerLeft: 'Soba',
  headerRight: '',
  body: [
    { text: 'Your glasses are off', tone: 'bright' },
    { text: 'Open Soba on them to see', tone: 'normal' },
    { text: 'your session here', tone: 'normal' },
  ],
  hint: '',
  freshness: 'live',
}

/** What your lens shows right now, or how to get it there. */
export function GlassesCard() {
  const live = useLive()
  const glasses = useGlassesList()
  const linked = (glasses.data?.length ?? 0) > 0

  if (live.source === 'demo') return <DemoGlassesCard />

  return (
    <section aria-labelledby="glasses-card" className="panel flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between">
        <h2 id="glasses-card" className="text-[16px] font-bold text-headline">
          Your glasses
        </h2>
        <span className="flex items-center gap-1.5 text-[12px] font-medium text-caption">
          <span
            aria-hidden
            className={cn(
              'size-1.5 rounded-full',
              live.presence === 'online' ? 'animate-pulse bg-status' : 'bg-dim',
            )}
          />
          {live.presence === 'online' ? 'On now' : linked ? 'Off' : 'Not linked'}
        </span>
      </div>
      {linked || live.presence === 'online' ? (
        <>
          <div className="force-dark rounded-[14px] p-3 [background:var(--soba-stage)]">
            <Lens view={live.presence === 'online' ? live.view : OFF_VIEW} bare />
          </div>
          <Link
            href={ROUTES.glasses}
            className="flex items-center justify-between text-sm font-medium text-command hover:underline"
          >
            Manage glasses <ChevronRight className="size-4" aria-hidden />
          </Link>
        </>
      ) : (
        <>
          <p className="text-sm text-caption">Open Sōba on your G2, then type the code it shows.</p>
          <Link href={ROUTES.link} className={buttonClasses('secondary', 'sm', 'self-start')}>
            Link your glasses
          </Link>
        </>
      )}
    </section>
  )
}

/** The demo's own deck, cycling like the landing lens. */
function DemoGlassesCard() {
  const { deck } = useLive()
  const story = [
    deck.find((c) => c.kind === 'session'),
    deck.find((c) => c.kind === 'position'),
    deck.find((c) => c.kind === 'prediction'),
  ].filter((c) => c !== undefined)
  const rotation = useLensRotation(story.length)
  const card = story[rotation.index]
  const view = card ? cardView(card, { now: Date.now(), connected: true }) : null
  return (
    <section aria-labelledby="glasses-card" className="panel flex flex-col gap-4 p-5">
      <h2 id="glasses-card" className="text-[16px] font-bold text-headline">
        On the glasses
      </h2>
      <div className="force-dark rounded-[14px] p-3 [background:var(--soba-stage)]">
        <Lens view={view} empty={['Loading the live demo…']} bare />
        <LensControls
          rotation={rotation}
          labels={story.map((c) => STORY_LABEL[c.kind] ?? 'a card')}
          className="mt-1"
        />
      </div>
      <p className="text-sm text-caption">
        Wearing G2? Open Sōba from the Even Hub and tap{' '}
        <span className="text-headline">Try the live demo</span>.
      </p>
    </section>
  )
}

/** The latest five things Sōba did or saw. */
export function RecentActivity() {
  const activity = useActivity('all', 5)
  const items = activity.data?.pages[0]?.activity ?? []
  return (
    <section aria-labelledby="recent-activity" className="panel flex flex-col p-5">
      <div className="flex items-center justify-between">
        <h2 id="recent-activity" className="text-[16px] font-bold text-headline">
          Activity
        </h2>
        <Link
          href={ROUTES.activity}
          className="touch-target text-sm font-medium text-command hover:underline"
        >
          See all
        </Link>
      </div>
      {activity.isPending ? (
        <div className="mt-4 flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-9 animate-pulse rounded-[10px] bg-control" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="mt-3 text-sm text-caption">Your trades and app changes show up here.</p>
      ) : (
        <ul className="mt-2">
          {items.map((a) => (
            <li key={a.id} className="flex items-start gap-3 border-b border-edge py-2.5 last:border-b-0">
              {a.venue ? (
                <Image
                  src={VENUE_LOGOS[a.venue as VenueId]}
                  alt=""
                  width={24}
                  height={24}
                  className="mt-0.5 size-6 rounded-[7px]"
                />
              ) : (
                <span className="mt-0.5 size-6 rounded-[7px] bg-control" />
              )}
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    'line-clamp-2 text-[13px]',
                    a.status === 'failed' ? 'text-down' : 'text-headline',
                  )}
                >
                  {a.status === 'failed' && <span className="sr-only">Failed: </span>}
                  {a.summary}
                </p>
                <p className="text-[12px] text-dim">
                  {a.venue ? `${VENUES[a.venue as VenueId].name} · ` : ''}
                  {ago(a.createdAt)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * Get started (§R4 J1): three steps, done ones ticked. Shown until all three
 * are done; the dashboard fills in as soon as the first app connects.
 */
export function GetStarted({ compact = false }: { compact?: boolean }) {
  const connections = useConnections()
  const glasses = useGlassesList()
  const me = useMe()
  const live = useLive()
  const steps = [
    {
      done: (connections.data ?? []).some((c) => c.status === 'active' || c.status === 'error'),
      title: 'Connect an app',
      body: 'Start with Practice: Hyperliquid Testnet or Bybit Demo Trading. No real money.',
      href: ROUTES.apps,
      action: 'Connect',
    },
    {
      done: (glasses.data?.length ?? 0) > 0,
      title: 'Link your glasses',
      body: 'Optional. Open Sōba on your G2 and type its code.',
      href: ROUTES.link,
      action: 'Link',
    },
    {
      done: live.presence === 'online' || me.data?.glassesOnline === true,
      title: 'Open Sōba on your glasses',
      body: 'Glance for what matters, tap to act.',
      href: ROUTES.glasses,
      action: 'See how',
    },
  ]
  const doneCount = steps.filter((s) => s.done).length
  if (compact && doneCount === steps.length) return null

  return (
    <section aria-labelledby="get-started" className="panel p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="get-started" className="text-[18px] font-bold text-headline">
          Get started
        </h2>
        <span className="text-sm text-caption">
          {doneCount} of {steps.length} done
        </span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-control" aria-hidden>
        <div
          className="h-full rounded-full bg-command transition-all"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>
      <ol className="mt-3">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className="flex items-center gap-4 border-b border-edge py-3.5 last:border-b-0"
          >
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold',
                step.done ? 'bg-command text-on-command' : 'bg-control text-caption',
              )}
            >
              <span aria-hidden>{step.done ? <Check className="size-4" /> : i + 1}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  'text-[15px] font-medium',
                  step.done ? 'text-caption line-through' : 'text-headline',
                )}
              >
                {step.done && <span className="sr-only">Done: </span>}
                {step.title}
              </p>
              {!step.done && <p className="text-[13px] text-caption">{step.body}</p>}
            </div>
            {!step.done && (
              <Link
                href={step.href}
                className={buttonClasses(
                  i === steps.findIndex((s) => !s.done) ? 'primary' : 'secondary',
                  'sm',
                )}
              >
                {step.action}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Shown when the viewed mode is empty but the other mode has apps. */
export function OtherModeNote({ mode, otherApps }: { mode: 'live' | 'test'; otherApps: number }) {
  const other = otherMode(mode)
  return (
    <section className="panel flex flex-wrap items-center justify-between gap-3 p-5">
      <p className="text-[15px] text-body">
        No {MODE_NAME[mode]} apps yet. You have {otherApps} in {MODE_NAME[other]}.
      </p>
      <div className="flex flex-wrap gap-2">
        <ShowModeButton mode={other} variant="primary" />
        <Link href={ROUTES.apps} className={buttonClasses('secondary', 'sm')}>
          Connect a {MODE_NAME[mode]} login
        </Link>
      </div>
    </section>
  )
}
