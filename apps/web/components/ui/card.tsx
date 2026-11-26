import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * A white card on the canvas (Zentra): 16px corners, a hairline ring and a soft
 * low shadow. Every section of every page is one of these.
 */
export function Card({
  as: Tag = 'section',
  padded = true,
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' | 'aside'; padded?: boolean }) {
  return (
    <Tag {...props} className={cn('rounded-lg bg-surface shadow-sm', padded && 'p-4 sm:p-5', className)} />
  )
}

/** A card's title row: the title, an optional line under it, and actions on the right. */
export function CardHeader({
  title,
  description,
  action,
  id,
  as: Heading = 'h2',
  className,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  id?: string
  as?: 'h2' | 'h3'
  className?: string
}) {
  return (
    <div className={cn('mb-4 flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <Heading id={id} className="text-base font-semibold tracking-[-0.01em] text-ink">
          {title}
        </Heading>
        {description && <p className="mt-0.5 text-sm text-muted-ink">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-1.5">{action}</div>}
    </div>
  )
}
