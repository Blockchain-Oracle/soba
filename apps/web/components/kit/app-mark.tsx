'use client'

import { type Condition, type Mode, VENUES, type VenueId } from '@soba/core'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { VenueLogo } from '@/components/kit/asset-icon'
import { FixLink } from '@/components/kit/fix-link'
import { cn } from '@/lib/utils'

/** An app's identity: its real logo and name, with an optional line under it. */
export function AppMark({
  venue,
  sub,
  size = 'md',
  className,
  name,
  custody,
}: {
  venue: VenueId
  sub?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  className?: string
  /** The Sōba demo wallet's own name and mark, in place of the app whose slot it fills. */
  name?: string
  custody?: 'server'
}) {
  return (
    <span className={cn('flex min-w-0 items-center gap-3', className)}>
      <VenueLogo venue={venue} custody={custody} size={size === 'lg' ? 'xl' : size === 'sm' ? 'sm' : 'lg'} />
      <span className="min-w-0">
        <span
          className={cn(
            'block truncate font-semibold text-ink',
            size === 'lg' ? 'text-xl' : size === 'sm' ? 'text-sm' : 'text-md',
          )}
        >
          {name ?? VENUES[venue].name}
        </span>
        {sub ? <span className="block truncate text-sm text-muted-ink">{sub}</span> : null}
      </span>
    </span>
  )
}

/** Real or Practice. Practice is the one violet in the product, always with its word. */
export function WorldPill({ mode, className }: { mode: Mode; className?: string }) {
  const practice = mode === 'test'
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium',
        practice ? 'bg-practice-soft text-practice' : 'bg-control text-muted-ink',
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', practice ? 'bg-practice' : 'bg-faint')} />
      {MODE_NAME[mode]}
    </span>
  )
}

/**
 * What this login can do now, from the graph: a neutral "Can trade" with a
 * check, or the reason in one line with its one fix. Never silent.
 */
export function LoginPill({
  condition,
  compact = false,
  className,
}: {
  condition: Condition | null
  /** Just the state, no fix link (where the fix is shown nearby, e.g. Home's Needs you). */
  compact?: boolean
  className?: string
}) {
  if (!condition)
    return (
      <span
        className={cn(
          'inline-flex h-6 items-center gap-1 rounded-full bg-control px-2.5 text-xs font-medium text-body',
          className,
        )}
      >
        <Check className="size-3" aria-hidden />
        Can trade
      </span>
    )
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-sm', className)}>
      <span className="inline-flex h-6 items-center rounded-full bg-warn-soft px-2.5 text-xs font-medium text-warn">
        {condition.copy}
      </span>
      {compact ? null : (
        <FixLink
          condition={condition}
          className="text-sm font-medium text-ink underline underline-offset-4 hover:text-body"
        />
      )}
    </span>
  )
}
