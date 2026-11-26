import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type AlertTone = 'info' | 'warn' | 'error' | 'success'

const STYLE: Record<AlertTone, { box: string; icon: typeof Info }> = {
  info: { box: 'bg-accent-soft text-ink [&_svg]:text-accent-ink', icon: Info },
  warn: { box: 'bg-warn-soft text-ink [&_svg]:text-warn', icon: TriangleAlert },
  error: { box: 'bg-down-soft text-ink [&_svg]:text-down', icon: CircleAlert },
  success: { box: 'bg-up-soft text-ink [&_svg]:text-up', icon: CircleCheck },
}

/** A message inside a page or form: what happened, in a line, and what to do about it. */
export function InlineAlert({
  tone = 'info',
  title,
  children,
  action,
  id,
  className,
}: {
  tone?: AlertTone
  title?: ReactNode
  children?: ReactNode
  action?: ReactNode
  id?: string
  className?: string
}) {
  const { box, icon: Icon } = STYLE[tone]
  return (
    <div
      id={id}
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex items-start gap-2.5 rounded-md px-3 py-2.5 text-sm', box, className)}
    >
      <Icon className="mt-px size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cn('text-body', title && 'mt-0.5')}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
