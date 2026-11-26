import { cn } from '@/lib/utils'

export type DotTone = 'live' | 'connecting' | 'stale' | 'error' | 'off'

const TONE: Record<DotTone, string> = {
  live: 'bg-status',
  connecting: 'bg-faint',
  stale: 'bg-warn',
  error: 'bg-down',
  off: 'bg-outline',
}

/** A health light. Pair it with words: colour alone never carries the meaning. */
export function StatusDot({
  tone,
  pulse,
  className,
}: {
  tone: DotTone
  pulse?: boolean
  className?: string
}) {
  return (
    <span aria-hidden className={cn('relative inline-flex size-2 shrink-0', className)}>
      {pulse && <span className={cn('absolute inset-0 animate-ping rounded-full opacity-60', TONE[tone])} />}
      <span className={cn('relative inline-flex size-2 rounded-full', TONE[tone])} />
    </span>
  )
}
