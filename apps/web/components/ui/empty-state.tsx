import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Nothing here yet: an icon, one line, at most one sentence more, and the one thing to do. */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  compact,
  className,
}: {
  icon?: LucideIcon
  title: ReactNode
  body?: ReactNode
  action?: ReactNode
  compact?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center text-center',
        compact ? 'gap-2 px-4 py-6' : 'gap-3 px-6 py-10',
        className,
      )}
    >
      {Icon && (
        <span className="grid size-10 place-items-center rounded-md bg-accent-soft text-accent-ink">
          <Icon className="size-5" aria-hidden />
        </span>
      )}
      <div className="max-w-sm">
        <p className="text-md font-semibold text-ink">{title}</p>
        {body && <p className="mt-1 text-sm text-muted-ink text-pretty">{body}</p>}
      </div>
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}
