'use client'

import type { GlassView } from '@soba/core'
import { cardView } from '@soba/glass-format'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useLive } from '@/components/app/live'
import { BrandQR } from '@/components/kit/qr'
import { STORY_LABEL } from '@/components/landing/demo-feed'
import { Lens } from '@/components/lens/lens'
import { LensControls } from '@/components/lens/lens-controls'
import { buttonClasses } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { StatusDot } from '@/components/ui/status-dot'
import { SITE_ORIGIN } from '@/lib/config'
import { useGlassesList } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { useLensRotation } from '@/lib/use-lens-rotation'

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

/**
 * Your glasses in the rail: what the lens shows right now, or, before they are
 * linked, the QR that opens the link page on your phone (Zentra's QR card).
 */
export function GlassesCard() {
  const live = useLive()
  const glasses = useGlassesList()
  if (live.source === 'demo') return <DemoGlassesCard />
  if (glasses.isPending) {
    return (
      <Card>
        <Loading label="Loading your glasses">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="mt-4 h-28 rounded-md" />
        </Loading>
      </Card>
    )
  }
  const linked = (glasses.data?.length ?? 0) > 0 || live.presence === 'online'
  if (!linked) return <LinkGlassesCard />
  const on = live.presence === 'online'
  return (
    <Card aria-labelledby="glasses-title">
      <CardHeader
        id="glasses-title"
        title="Your glasses"
        action={
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-ink">
            <StatusDot tone={on ? 'live' : 'off'} pulse={on} />
            {on ? 'On now' : 'Off'}
          </span>
        }
        className="mb-3"
      />
      <div className="rounded-md p-3 [background:var(--soba-stage)]">
        <Lens view={on ? live.view : OFF_VIEW} bare />
      </div>
      <Link
        href={ROUTES.glasses}
        className="mt-3 flex items-center justify-between text-sm font-medium text-accent-ink hover:underline"
      >
        Manage glasses <ChevronRight className="size-4" aria-hidden />
      </Link>
    </Card>
  )
}

/** Before glasses are linked: scan to open the link page on the phone the G2 pairs with. */
function LinkGlassesCard() {
  const url = `${SITE_ORIGIN}${ROUTES.link}`
  return (
    <Card aria-labelledby="link-title">
      <CardHeader
        id="link-title"
        title="Link your glasses"
        description="Open Sōba on your G2: it shows a code. Scan this to type it on your phone."
        className="mb-3"
      />
      <div className="rounded-lg bg-raised p-4">
        <BrandQR
          value={url}
          label="QR code that opens Sōba’s link page"
          className="mx-auto w-full max-w-[176px]"
        />
      </div>
      <Link href={ROUTES.link} className={buttonClasses('primary', 'md', 'mt-3 w-full')}>
        Type the code here instead
      </Link>
    </Card>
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
    <Card aria-labelledby="glasses-title">
      <CardHeader id="glasses-title" title="On the glasses" className="mb-3" />
      <div className="rounded-md p-3 [background:var(--soba-stage)]">
        <Lens view={view} empty={['Loading the live demo…']} bare />
        <LensControls
          rotation={rotation}
          labels={story.map((c) => STORY_LABEL[c.kind] ?? 'a card')}
          className="mt-1"
        />
      </div>
      <p className="mt-3 text-sm text-muted-ink">
        Wearing G2? Open Sōba from the Even Hub and tap <span className="text-ink">Try the live demo</span>.
      </p>
    </Card>
  )
}
