'use client'

import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { keepOpenForWalletPicker } from '@/lib/wallet-picker'
import { Button } from './button'
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from './drawer'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from './sheet'

/** Where a sheet becomes a side panel instead of a bottom drawer. */
export const SHEET_DESKTOP_QUERY = '(min-width: 768px)'

/**
 * One overlay for details and flows: a panel from the right on desktop, a
 * drawer from the bottom on phones. Same header (title, a line, close) and a
 * scrolling body either way; an optional footer stays put.
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  icon,
  width = 'md',
  actions,
  footer,
  children,
  className,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  /** A logo or icon before the title. */
  icon?: ReactNode
  /** Small header buttons, left of Close (Ask's "New chat"). */
  actions?: ReactNode
  width?: 'sm' | 'md' | 'lg'
  footer?: ReactNode
  children: ReactNode
  className?: string
}) {
  const desktop = useMediaQuery(SHEET_DESKTOP_QUERY)
  const header = (Title: typeof SheetTitle | typeof DrawerTitle, Description: typeof SheetDescription) => (
    <div
      className={cn('flex items-start gap-3 border-b border-hairline px-5 py-4', actions ? 'pr-24' : 'pr-14')}
    >
      {icon && <div className="shrink-0 pt-0.5">{icon}</div>}
      <div className="min-w-0 flex-1">
        <Title className="text-lg font-semibold tracking-[-0.01em] text-ink">{title}</Title>
        {description ? (
          <Description className="mt-0.5 text-sm text-muted-ink">{description}</Description>
        ) : (
          <Description className="sr-only">{typeof title === 'string' ? title : 'Details'}</Description>
        )}
      </div>
    </div>
  )
  const body = (
    <>
      <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5', className)}>
        {children}
      </div>
      {footer && <div className="border-t border-hairline bg-surface px-5 py-4">{footer}</div>}
    </>
  )

  if (desktop) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className={cn(
            'gap-0 bg-surface p-0 shadow-lg sm:max-w-none',
            width === 'sm' && 'w-[400px]',
            width === 'md' && 'w-[480px]',
            width === 'lg' && 'w-[600px]',
          )}
          {...keepOpenForWalletPicker}
        >
          <div className="relative">
            {header(SheetTitle, SheetDescription)}
            <div className="absolute top-3.5 right-3.5 flex items-center gap-1">
              {actions}
              <SheetClose asChild>
                <Button variant="ghost" size="sm" icon aria-label="Close">
                  <X className="size-4" aria-hidden />
                </Button>
              </SheetClose>
            </div>
          </div>
          {body}
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92dvh] rounded-t-2xl bg-surface" {...keepOpenForWalletPicker}>
        <div className="relative">
          {header(DrawerTitle, DrawerDescription as typeof SheetDescription)}
          <div className="absolute top-3.5 right-3.5 flex items-center gap-1">
            {actions}
            <DrawerClose asChild>
              <Button variant="ghost" size="sm" icon aria-label="Close">
                <X className="size-4" aria-hidden />
              </Button>
            </DrawerClose>
          </div>
        </div>
        {body}
      </DrawerContent>
    </Drawer>
  )
}
