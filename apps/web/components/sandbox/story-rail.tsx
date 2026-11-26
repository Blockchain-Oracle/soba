'use client'

import { Check } from 'lucide-react'
import Link from 'next/link'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import type { Cue, Story } from './stories'

/** Where a step happens, in a word or two beside it. */
const CUE_WORDS: Record<Cue, string> = {
  up: 'Swipe up',
  down: 'Swipe down',
  tap: 'Tap',
  double: 'Double-tap',
  long: 'Hold to talk',
  menu: 'Menu',
  chart: 'Chart',
  phone: 'Phone',
}

/**
 * The four stories, one open at a time (Arcade's step rail): its steps tick
 * as they happen, the next one names where it happens (the temple, the
 * menu, the chart, the phone), and finished stories keep their tick.
 */
export function StoryRail({
  stories,
  done,
  current,
  onPick,
  className,
}: {
  stories: Story[]
  /** Steps done per story id (never goes back). */
  done: Record<string, number>
  current: string
  onPick: (id: string) => void
  className?: string
}) {
  return (
    <nav aria-label="Stories to try" className={cn('flex flex-col gap-2', className)}>
      {stories.map((story, i) => {
        const count = done[story.id] ?? 0
        const complete = count >= story.steps.length
        const open = story.id === current
        return (
          <section
            key={story.id}
            className={cn(
              'rounded-xl ring-1 ring-inset transition-colors',
              open ? 'bg-surface ring-rule' : 'ring-transparent hover:bg-surface/60',
            )}
          >
            <button
              type="button"
              onClick={() => onPick(story.id)}
              aria-expanded={open}
              className="flex w-full items-start gap-3 rounded-xl p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span
                aria-hidden
                className={cn(
                  'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                  complete
                    ? 'bg-lens text-[#04120a]'
                    : open
                      ? 'bg-ink text-canvas'
                      : 'bg-control text-muted-ink',
                )}
              >
                {complete ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-semibold text-ink">
                  {story.title}
                  {complete && <span className="sr-only"> (done)</span>}
                </span>
                <span className="text-xs text-muted-ink">{story.blurb}</span>
              </span>
            </button>
            {open && (
              <ol className="flex flex-col gap-2 px-3 pb-3 pl-12">
                {story.steps.map((step, s) => {
                  const ticked = s < count
                  const next = s === count
                  return (
                    <li
                      key={step.text}
                      aria-current={next ? 'step' : undefined}
                      className={cn(
                        'flex items-start gap-2 text-sm',
                        ticked ? 'text-muted-ink' : next ? 'text-ink' : 'text-faint',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'mt-1.5 size-2 shrink-0 rounded-full',
                          ticked ? 'bg-lens' : next ? 'bg-lens/60 ring-2 ring-lens/30' : 'bg-control',
                        )}
                      />
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className={cn(ticked && 'line-through decoration-faint')}>{step.text}</span>
                        {next && step.cue && (
                          <span className="text-2xs font-medium text-lens">{CUE_WORDS[step.cue]}</span>
                        )}
                      </span>
                      {ticked && <span className="sr-only"> (done)</span>}
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        )
      })}
      {stories.every((s) => (done[s.id] ?? 0) >= s.steps.length) && (
        <section className="mt-2 flex flex-col gap-2 rounded-xl bg-lens/10 p-4 ring-1 ring-lens/30 ring-inset">
          <p className="text-sm font-semibold text-ink">That’s Sōba</p>
          <p className="text-xs text-muted-ink">
            Rescued, locked in, said out loud, and watched for you. Sign up to keep your shortcuts and connect
            your own accounts.
          </p>
          <Link
            href={`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.shortcuts)}`}
            className="self-start rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90"
          >
            Sign up free
          </Link>
        </section>
      )}
    </nav>
  )
}
