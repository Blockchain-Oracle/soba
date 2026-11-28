'use client'

import type { Gesture } from '@soba/core'
import { ArrowDown, ArrowUp, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { type KeyboardEvent, useCallback, useRef, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { useVirtualGlasses } from '@/components/sandbox/use-virtual-glasses'
import { buttonClasses } from '@/components/ui/button'
import { api } from '@/lib/api'
import { authClient, isGuest } from '@/lib/auth-client'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { useFilmLens } from './film-lens'

/** One line about what just happened, so features are found by doing (R6-12). */
const DISCOVERY: Record<string, string> = {
  up: 'A swipe on the temple moves the selection.',
  down: 'A swipe on the temple moves the selection.',
  tap: 'One tap opens, or sends once you have read it back.',
  double: 'Double-tap is always the way back.',
  long: 'Hold to talk on the glasses. Here, type what you would say.',
}

/**
 * The film's last chapter: the lens you can use. Try lends
 * the visitor Sōba's practice accounts (no sign-up, no real money); the lens
 * then runs the same Navigator and socket the glasses do, so every screen is
 * Lens 3.0 on live practice data. It starts only when the visitor asks.
 */
export function TryLens() {
  const views = useFilmLens()
  const session = authClient.useSession()
  const member = Boolean(session.data && !isGuest(session.data.user))
  const [phase, setPhase] = useState<'idle' | 'starting' | 'on' | 'refused'>('idle')
  const [why, setWhy] = useState('')
  const [said, setSaid] = useState('Use the arrows, Tap and Double-tap, or your keyboard.')
  const glasses = useVirtualGlasses(phase === 'on')
  const pad = useRef<HTMLDivElement>(null)

  const start = useCallback(async () => {
    // Until the session is known, a guest sign-in could replace a member's own session.
    if (session.isPending) return
    setPhase('starting')
    try {
      if (!session.data) {
        const { error } = await authClient.signIn.anonymous()
        if (error) throw new Error(error.message ?? 'Try can’t open right now.')
      }
      await api('/api/try/start', { method: 'POST' })
      setPhase('on')
      // The keyboard drives the lens once it has focus.
      pad.current?.focus()
    } catch (err) {
      setWhy(err instanceof Error ? err.message : 'Try can’t open right now. Come back in a few minutes.')
      setPhase('refused')
    }
  }, [session.data, session.isPending])

  const press = useCallback(
    (g: Gesture) => {
      glasses.gesture(g)
      setSaid(DISCOVERY[g] ?? said)
    },
    [glasses, said],
  )

  // The keyboard is the temple pad, only while the lens has focus: arrows swipe, Enter taps,
  // Escape goes back. Everywhere else on the page the keys keep their own jobs.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (phase !== 'on' || e.target !== e.currentTarget) return
    const g = ({ ArrowUp: 'up', ArrowDown: 'down', Enter: 'tap', Escape: 'double' } as const)[
      e.key as 'ArrowUp'
    ]
    if (!g) return
    e.preventDefault()
    press(g)
  }

  const live = phase === 'on' && glasses.view
  const waiting = phase === 'starting' || (phase === 'on' && !glasses.view)
  return (
    <section
      data-theme="dark"
      id="try"
      aria-labelledby="try-title"
      className="stage scroll-mt-24 px-5 py-20 md:px-10 md:py-28"
    >
      <div className="mx-auto grid max-w-[1180px] items-center gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <p className="text-md text-accent-ink">The last chapter is yours</p>
          <h2 id="try-title" className="text-heading-lg mt-2 text-on-stage">
            Now use it.
          </h2>
          <p className="mt-3 max-w-[440px] text-lg text-on-stage-dim">
            A real lens on practice accounts Sōba lends you. Move, open, read back, send. No glasses, no
            sign-up, no real money.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {member ? (
              <Link href={ROUTES.app} className={buttonClasses('primary')}>
                Open your Home
              </Link>
            ) : phase === 'idle' || phase === 'refused' ? (
              <button
                type="button"
                disabled={session.isPending}
                onClick={() => void start()}
                className={buttonClasses('primary')}
              >
                Start the lens
              </button>
            ) : null}
            <Link href={ROUTES.signIn} className={buttonClasses('on-stage')}>
              Connect your own apps
            </Link>
          </div>
          {phase === 'refused' && <p className="mt-4 text-sm text-down">{why}</p>}
        </div>

        <div>
          <div
            ref={pad}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the lens takes the keyboard like the temple pad
            tabIndex={0}
            role="application"
            aria-label="Practice lens: arrows move, Enter taps, Escape goes back"
            onKeyDown={onKey}
            className="relative rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-lens/60"
          >
            <Lens view={live ? glasses.view : views.home} />
            {!live && !member && (
              <div className="absolute inset-0 grid place-items-center bg-black/45 backdrop-blur-[2px]">
                {waiting ? (
                  <span className="flex items-center gap-2 text-on-stage">
                    <Loader2 className="size-4 animate-spin" aria-hidden /> Lending you practice accounts…
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={session.isPending}
                    onClick={() => void start()}
                    className={buttonClasses('primary')}
                  >
                    Start the lens
                  </button>
                )}
              </div>
            )}
          </div>
          <div
            className={cn(
              'mt-4 flex flex-wrap items-center gap-2',
              !live && 'pointer-events-none opacity-40',
            )}
          >
            <Pad label="Swipe up" onPress={() => press('up')}>
              <ArrowUp className="size-4" aria-hidden />
            </Pad>
            <Pad label="Swipe down" onPress={() => press('down')}>
              <ArrowDown className="size-4" aria-hidden />
            </Pad>
            <Pad label="Tap" onPress={() => press('tap')}>
              Tap
            </Pad>
            <Pad label="Double-tap" onPress={() => press('double')}>
              Double-tap
            </Pad>
            <p className="ml-1 text-sm text-on-stage-dim" aria-live="polite">
              {said}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

function Pad({
  label,
  onPress,
  children,
}: {
  label: string
  onPress: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onPress}
      className="inline-flex h-10 min-w-10 items-center justify-center rounded-lg border border-white/12 bg-white/5 px-3 text-sm text-on-stage transition-colors hover:bg-white/10 active:bg-white/15"
    >
      {children}
    </button>
  )
}
