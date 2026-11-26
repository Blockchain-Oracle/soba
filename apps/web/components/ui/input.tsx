import type * as React from 'react'
import { cn } from '@/lib/utils'

/** shadcn Input, restyled with Sōba tokens (control surface, hairline rule, signal focus ring). */
function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-11 w-full min-w-0 rounded-control border border-field bg-control px-3 py-1 font-mono text-sm text-ink outline-none transition-[color,box-shadow] placeholder:text-muted-ink selection:bg-accent selection:text-on-accent disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:border-accent focus-visible:ring-[3px] focus-visible:ring-accent/25',
        'aria-invalid:border-down aria-invalid:ring-down/20',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
