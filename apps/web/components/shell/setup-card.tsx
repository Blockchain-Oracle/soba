'use client'

import { ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { buttonClasses } from '@/components/ui/button'
import { useConnections, useGlassesList, useTelegram, useWatchlist } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

const DISMISSED_KEY = 'soba.setupDismissed'

export type SetupStepId = 'glasses' | 'app' | 'watch' | 'telegram'

export interface SetupStep {
  id: SetupStepId
  label: string
  href: string
  done: boolean
}

/** The four things that make Sōba useful, in order. Unknown (still loading) counts as not done. */
export function useSetupSteps(): { steps: SetupStep[]; loading: boolean } {
  const connections = useConnections()
  const glasses = useGlassesList()
  const watchlist = useWatchlist()
  const telegram = useTelegram()
  const loading = connections.isPending || glasses.isPending || watchlist.isPending || telegram.isPending
  // Glasses first: Sōba is for the G2, everything else feeds the lens.
  const steps: SetupStep[] = [
    { id: 'glasses', label: 'Link your glasses', href: ROUTES.link, done: (glasses.data ?? []).length > 0 },
    {
      id: 'app',
      label: 'Connect an app',
      href: ROUTES.apps,
      done: (connections.data ?? []).some((c) => c.status === 'active' || c.status === 'error'),
    },
    {
      id: 'watch',
      label: 'Watch a coin',
      href: ROUTES.markets,
      done: (watchlist.data?.items ?? []).length > 0,
    },
  ]
  // Telegram only where its bot runs.
  if (telegram.data?.available) {
    steps.push({
      id: 'telegram',
      label: 'Connect Telegram',
      href: ROUTES.telegram,
      done: Boolean(telegram.data.linked),
    })
  }
  return { steps, loading }
}

/**
 * Finish setup: Zentra's card in the shape of Dashboard Shell's quota card
 * (21st.dev, @isaiahbjork): the count, a meter, the next step one press away,
 * and a way to put it aside. It goes away once everything is done.
 */
export function SetupCard({ className }: { className?: string }) {
  const { steps, loading } = useSetupSteps()
  const [dismissed, setDismissed] = useState(true)
  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISSED_KEY) === '1')
    } catch {
      setDismissed(false)
    }
  }, [])
  const pathname = usePathname()
  const done = steps.filter((s) => s.done).length
  const next = steps.find((s) => !s.done)
  // A new account's Overview shows this same checklist, opened: no second copy beside it.
  const onNewOverview = pathname === ROUTES.app && !steps.find((s) => s.id === 'app')?.done
  if (loading || dismissed || !next || onNewOverview) return null
  const pct = Math.round((done / steps.length) * 100)

  return (
    <section
      aria-labelledby="setup-title"
      className={cn('rounded-lg bg-surface p-3 shadow-sm ring-1 ring-hairline ring-inset', className)}
    >
      <div className="flex items-baseline justify-between">
        <h2 id="setup-title" className="text-sm font-semibold text-ink">
          Finish setup
        </h2>
        <span className="text-xs font-medium text-muted-ink num">
          {done} of {steps.length}
        </span>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a styled bar with role="meter", as Dashboard Shell does; <meter> can't take the accent fill */}
      <div
        role="meter"
        aria-label="Setup done"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={done}
        aria-valuetext={`${done} of ${steps.length} done`}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-control"
      >
        <div
          className="h-full rounded-full accent-fill transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <ol className="sr-only">
        {steps.map((step) => (
          <li key={step.label}>
            {step.label}: {step.done ? 'done' : 'not yet'}
          </li>
        ))}
      </ol>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-ink">
        <ArrowRight className="size-3 text-accent-ink" strokeWidth={2.25} aria-hidden />
        Next: {next.label.toLowerCase()}
      </p>
      <div className="mt-2.5 flex items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => {
            setDismissed(true)
            try {
              localStorage.setItem(DISMISSED_KEY, '1')
            } catch {}
          }}
          className={buttonClasses('ghost', 'sm')}
        >
          Skip
        </button>
        <Link href={next.href} className={buttonClasses('primary', 'sm')}>
          Next
        </Link>
      </div>
    </section>
  )
}
