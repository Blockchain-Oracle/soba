'use client'

import { type GlassView, VENUES, type VenueId } from '@soba/core'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { LensStage } from '@/components/lens/lens-stage'
import { buttonClasses } from '@/components/ui/button'
import { api } from '@/lib/api'
import { authClient, isGuest } from '@/lib/auth-client'
import { linesView } from '@/lib/lens-view'
import { ROUTES } from '@/lib/routes'

interface TryStatus {
  apps: { venue: VenueId; connectionId: string }[]
  busy: VenueId[]
  until: number
}

/** Where a busy app's name was, for the next page to say. */
export const TRY_BUSY_KEY = 'soba.try.busy'
/** How long the lens shows what was lent before Home opens. */
const SHOW_LENT_MS = 1200

/** While a seat is found. */
const FINDING = linesView('Try', [
  { text: 'Finding you a seat…', tone: 'bright' },
  { text: 'Practice accounts, no real money', tone: 'dim' },
])

/** What was lent, each app with its mark, the way the glasses' Home lists apps (Lens 3.0). */
function lentView(status: TryStatus): GlassView {
  const rows = [
    ...status.apps.map((a) => ({
      text: `${VENUES[a.venue].name} Demo`,
      // Binance Demo is one login for everyone; the others are this visitor's own.
      value: a.venue === 'binance' ? 'shared' : 'yours',
      venue: a.venue,
      tone: 'normal' as const,
    })),
    ...status.busy.map((v) => ({ text: VENUES[v].name, value: 'busy', venue: v, tone: 'dim' as const })),
  ].slice(0, 4)
  return {
    ...linesView(
      'Try · Practice',
      rows.map((r) => ({ text: `${r.text} · ${r.value}`, tone: r.tone })),
    ),
    // The glasses' own Home look: app marks beside the rows, the count in dot digits.
    layout: {
      kind: 'home',
      big: String(status.apps.length),
      caption: status.apps.length === 1 ? 'app lent to you' : 'apps lent to you',
      sub: 'kept while you use them',
      rows,
      selected: -1,
    },
  }
}

/**
 * Try (`37-try-and-first-run.md`): a visitor with nothing set up becomes a
 * guest, gets Sōba's practice accounts lent to them, and lands in the real
 * app. A signed-in member goes to their own Home: their accounts have Practice.
 */
export function StartTry() {
  const router = useRouter()
  const session = authClient.useSession()
  const [refused, setRefused] = useState<string | null>(null)
  const [lent, setLent] = useState<TryStatus | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (session.isPending || started.current) return
    if (session.data && !isGuest(session.data.user)) {
      router.replace(ROUTES.app)
      return
    }
    started.current = true
    void (async () => {
      if (!session.data) {
        const { error } = await authClient.signIn.anonymous()
        if (error) {
          setRefused(error.message ?? 'Try can’t open right now. Come back in a few minutes.')
          return
        }
      }
      try {
        const status = await api<TryStatus>('/api/try/start', { method: 'POST' })
        try {
          sessionStorage.setItem(TRY_BUSY_KEY, status.busy.map((v) => VENUES[v].name).join(', '))
        } catch {}
        setLent(status)
        setTimeout(() => router.replace(ROUTES.app), SHOW_LENT_MS)
      } catch (err) {
        setRefused(err instanceof Error ? err.message : 'Try can’t open right now.')
      }
    })()
  }, [session.isPending, session.data, router])

  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-center gap-2 bg-lens-ground px-4 text-center">
      {refused ? (
        <>
          <h1 className="text-xl font-semibold text-ink">Not right now</h1>
          <p className="text-md text-muted-ink">{refused}</p>
          <Link href={ROUTES.signIn} className={buttonClasses('primary', 'md')}>
            Sign up free
          </Link>
        </>
      ) : (
        <>
          <LensStage
            view={lent ? lentView(lent) : FINDING}
            light={lent ? 'done' : 'checking'}
            className="mb-4 max-w-[420px]"
          />
          <h1 className="text-lg font-semibold text-ink" aria-live="polite">
            {lent ? 'Your practice accounts are ready' : 'Opening Sōba'}
          </h1>
          <p className="text-sm text-muted-ink">Nothing to set up, no real money.</p>
        </>
      )}
    </main>
  )
}
