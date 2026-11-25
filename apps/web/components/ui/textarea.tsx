import type * as React from 'react'
import { cn } from '@/lib/utils'

/** shadcn Textarea, restyled to match Input (for multi-line keys). */
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'min-h-24 w-full min-w-0 rounded-control border border-field bg-control px-3 py-2 font-mono text-xs text-headline outline-none transition-[color,box-shadow] placeholder:text-dim disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:border-signal focus-visible:ring-[3px] focus-visible:ring-signal/25',
        'aria-invalid:border-down aria-invalid:ring-down/20',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
