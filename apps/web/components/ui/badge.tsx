import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type BadgeTone = 'neutral' | 'accent' | 'up' | 'down' | 'warn' | 'outline'

const TONE: Record<BadgeTone, string> = {
  neutral: 'bg-control text-body',
  accent: 'bg-accent-soft text-accent-ink',
  up: 'bg-up-soft text-up',
  down: 'bg-down-soft text-down',
  warn: 'bg-warn-soft text-warn',
  outline: 'bg-surface text-body ring-1 ring-rule ring-inset',
}

/** A small label: a status, a mode, a count. Never a button (use Button for that). */
export function Badge({
  tone = 'neutral',
  size = 'sm',
  className,
  children,
}: {
  tone?: BadgeTone
  size?: 'xs' | 'sm'
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-sm font-medium whitespace-nowrap',
        size === 'xs' ? 'h-5 px-1.5 text-2xs' : 'h-6 px-2 text-xs',
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
