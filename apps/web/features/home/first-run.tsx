'use client'

import { Check } from 'lucide-react'
import Link from 'next/link'
import { Skeleton } from '@/components/ui/skeleton'
import { useSetupSteps } from '@/features/home/setup-steps'
import { cn } from '@/lib/utils'

/**
 * Getting started, until it's done: link your glasses, connect an app
 * (Practice first: pretend money), watch a coin, connect Telegram. It stays on
 * Home until every step is done, and each step opens where it's done.
 */
export function FirstRun() {
  const { steps, loading } = useSetupSteps()
  if (loading) return <Skeleton className="h-56 rounded-lg" />
  const done = steps.filter((s) => s.done).length
  if (done === steps.length) return null
  return (
    <section aria-labelledby="first-run" className="rounded-lg bg-surface p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="first-run" className="text-lg font-semibold text-ink">
          Set up Sōba
        </h2>
        <span className="num text-sm text-muted-ink">
          {done} of {steps.length}
        </span>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-control">
        <div
          className="h-full rounded-full bg-ink transition-all"
          style={{ width: `${(done / steps.length) * 100}%` }}
        />
      </div>
      <ol className="mt-4 flex flex-col gap-1">
        {steps.map((step, i) => (
          <li key={step.id}>
            <Link
              href={step.href}
              className={cn(
                'flex items-center gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-raised',
                step.done && 'pointer-events-none',
              )}
            >
              <span
                className={cn(
                  'num grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium',
                  step.done ? 'bg-up-soft text-up' : 'bg-control text-muted-ink',
                )}
              >
                {step.done ? <Check className="size-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn('text-md', step.done ? 'text-muted-ink line-through' : 'text-ink')}>
                {step.label}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
