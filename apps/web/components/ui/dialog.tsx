'use client'

import { ArrowLeft, X } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * A short task with one outcome (the container rule): connect an app, paste a
 * key, confirm. Centred, sized to its content, blocking until done or closed.
 * The header carries an optional back arrow, a title and a close button.
 */
export const Dialog = DialogPrimitive.Root

export function DialogContent({
  className,
  children,
  size = 'md',
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { size?: 'sm' | 'md' | 'lg' }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        className={cn(
          'fixed top-1/2 left-1/2 z-50 flex max-h-[min(88dvh,760px)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-surface shadow-lg outline-none focus-visible:outline-none',
          'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
          size === 'sm' ? 'max-w-sm' : size === 'lg' ? 'max-w-2xl' : 'max-w-md',
          className,
        )}
        // Focus lands on the dialog itself, not its first button (no ring on open); Tab moves in.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          ;(event.currentTarget as HTMLElement | null)?.focus()
        }}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

/** Back (when given), the title in the middle, close on the right. */
export function DialogHeader({
  title,
  description,
  onBack,
  leading,
}: {
  title: ReactNode
  description?: ReactNode
  onBack?: () => void
  /** A logo or icon before the title. */
  leading?: ReactNode
}) {
  return (
    <div className="flex items-start gap-3 border-b border-hairline px-5 py-4">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="touch-target -ml-1 grid size-8 shrink-0 place-items-center rounded-sm text-muted-ink hover:bg-control hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
        </button>
      ) : null}
      {leading ? <div className="shrink-0">{leading}</div> : null}
      <div className="min-w-0 flex-1">
        <DialogPrimitive.Title className="text-md font-semibold text-ink">{title}</DialogPrimitive.Title>
        {description ? (
          <DialogPrimitive.Description className="mt-0.5 text-sm text-muted-ink">
            {description}
          </DialogPrimitive.Description>
        ) : (
          <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
        )}
      </div>
      <DialogPrimitive.Close
        aria-label="Close"
        className="touch-target -mr-1 grid size-8 shrink-0 place-items-center rounded-sm text-muted-ink hover:bg-control hover:text-ink"
      >
        <X className="size-4" aria-hidden />
      </DialogPrimitive.Close>
    </div>
  )
}

export function DialogBody({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-5', className)} {...props} />
}
