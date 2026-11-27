'use client'

import type { ReactNode } from 'react'
import { Dialog, DialogBody, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer'
import { useMediaQuery } from '@/lib/use-media-query'
import { keepOpenForWalletPicker } from '@/lib/wallet-picker'

const DESKTOP = '(min-width: 768px)'

/**
 * One task, one container: a centred dialog from 768px, a bottom drawer on
 * phones (thumb reach). Same header, same body, same footer either way.
 */
export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  leading,
  onBack,
  size,
  footer,
  wallets,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  leading?: ReactNode
  onBack?: () => void
  size?: 'sm' | 'md' | 'lg'
  footer?: ReactNode
  /** The wallet picker opens over it: its clicks must not close this. */
  wallets?: boolean
  children: ReactNode
}) {
  const keep = wallets ? keepOpenForWalletPicker : undefined
  const desktop = useMediaQuery(DESKTOP)
  if (desktop)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent size={size} {...keep}>
          <DialogHeader title={title} description={description} leading={leading} onBack={onBack} />
          <DialogBody>{children}</DialogBody>
          {footer}
        </DialogContent>
      </Dialog>
    )
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92dvh] outline-none focus-visible:outline-none" {...keep}>
        <div className="flex items-center gap-3 px-5 pt-2 pb-3">
          {leading}
          <div className="min-w-0">
            <DrawerTitle className="text-md font-semibold text-ink">{title}</DrawerTitle>
            <DrawerDescription className={description ? 'text-sm text-muted-ink' : 'sr-only'}>
              {description ?? title}
            </DrawerDescription>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer}
      </DrawerContent>
    </Drawer>
  )
}
