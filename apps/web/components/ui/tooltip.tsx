'use client'

import { Tooltip as T } from 'radix-ui'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** One provider at the root: tooltips open after a short pause, and instantly between neighbours. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <T.Provider delayDuration={350} skipDelayDuration={150}>
      {children}
    </T.Provider>
  )
}

/**
 * A short explanation on hover and keyboard focus. Extra, never essential:
 * whatever a control does must also be clear without it (phones have no hover).
 */
export function Tip({
  label,
  side = 'top',
  children,
  className,
}: {
  label: ReactNode
  side?: 'top' | 'right' | 'bottom' | 'left'
  children: ReactNode
  className?: string
}) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className={cn(
            'z-[70] max-w-64 rounded-sm bg-ink px-2 py-1 text-xs font-medium text-surface shadow-md animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
            className,
          )}
        >
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
}
