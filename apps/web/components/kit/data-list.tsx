import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Facts as label / value rows with hairlines between (a detail sheet, a receipt). */
export function DataList({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn('divide-y divide-hairline', className)}>{children}</dl>
}

export function DataRow({
  label,
  children,
  tone,
}: {
  label: ReactNode
  children: ReactNode
  tone?: 'up' | 'down' | 'warn'
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted-ink">{label}</dt>
      <dd
        className={cn(
          'num text-right text-md font-medium',
          tone === 'up'
            ? 'text-up'
            : tone === 'down'
              ? 'text-down'
              : tone === 'warn'
                ? 'text-warn'
                : 'text-ink',
        )}
      >
        {children}
      </dd>
    </div>
  )
}
