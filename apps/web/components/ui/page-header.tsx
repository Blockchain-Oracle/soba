import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** The top of a page: its name, one line at most, and its actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3', className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">{title}</h1>
        {description && <p className="mt-1 text-md text-muted-ink">{description}</p>}
      </div>
      {/* On a phone the actions take their own full row under the title. */}
      {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full">{actions}</div>}
    </header>
  )
}
