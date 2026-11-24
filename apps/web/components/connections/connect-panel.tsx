'use client'

import { VENUES, type VenueId } from '@soba/core'
import { AlertTriangle, Check, Info } from 'lucide-react'
import Image from 'next/image'
import type { ReactNode } from 'react'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'

/**
 * Connecting happens in its own focused panel (Visitors' "Connect Stripe"
 * reference): a side sheet on desktop, a bottom drawer on phones, so the flow
 * never unfolds inside the page and the list stays put behind it.
 */
export function ConnectPanel({
  venue,
  open,
  onOpenChange,
  children,
}: {
  venue: VenueId | null
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  const desktop = useMediaQuery('(min-width: 768px)')
  const info = venue ? VENUES[venue] : null
  const logo = venue ? VENUE_LOGOS[venue] : undefined

  const header = info && (
    <div className="flex items-center gap-3">
      {logo && <Image src={logo} alt="" width={40} height={40} className="size-10 rounded-[9px]" />}
      <div className="text-left">
        <p className="text-[22px] leading-tight tracking-[-0.03em] text-headline">Connect {info.name}</p>
        <p className="text-[14px] text-caption">{info.blurb}</p>
      </div>
    </div>
  )

  if (desktop) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto border-edge bg-canvas p-0 sm:max-w-[560px]"
        >
          <SheetHeader className="sticky top-0 z-10 border-b border-edge bg-canvas/95 p-6 backdrop-blur">
            <SheetTitle asChild>{header ?? <span />}</SheetTitle>
            <SheetDescription className="sr-only">{info?.connectWith}</SheetDescription>
          </SheetHeader>
          <div className="p-6">{children}</div>
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[94dvh] border-edge bg-canvas">
        <DrawerHeader className="border-b border-edge px-5 pb-4">
          <DrawerTitle asChild>{header ?? <span />}</DrawerTitle>
          <DrawerDescription className="sr-only">{info?.connectWith}</DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto px-5 pt-5 pb-[max(env(safe-area-inset-bottom),24px)]">{children}</div>
      </DrawerContent>
    </Drawer>
  )
}

export interface ReportLine {
  label: string
  status: 'pass' | 'warn' | 'info'
  detail?: string
}

/** What the exchange itself said about the key, shown before the user leaves the flow. */
export function SafetyReceipt({
  title,
  accountRef,
  report,
  actions,
}: {
  title: string
  accountRef?: string
  report: ReportLine[]
  actions: ReactNode
}) {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <span className="flex size-11 items-center justify-center rounded-full bg-command text-on-command">
          <Check aria-hidden className="size-5" />
        </span>
        <div>
          <p className="text-[26px] tracking-[-0.03em] text-headline">{title}</p>
          {accountRef && <p className="mt-1 font-mono text-[13px] text-caption">{accountRef}</p>}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <p className="eyebrow">What the exchange reported</p>
        <ul className="ruled grid-cols-1">
          {report.map((line) => (
            <li key={line.label} className="flex items-start gap-3 px-4 py-3">
              <span
                className={cn(
                  'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full',
                  line.status === 'pass' && 'bg-command/15 text-command',
                  line.status === 'warn' && 'bg-warn/15 text-warn',
                  line.status === 'info' && 'bg-band text-caption',
                )}
              >
                {line.status === 'pass' ? (
                  <Check aria-hidden className="size-3" />
                ) : line.status === 'warn' ? (
                  <AlertTriangle aria-hidden className="size-3" />
                ) : (
                  <Info aria-hidden className="size-3" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-[15px] text-headline">{line.label}</p>
                {line.detail && <p className="text-[14px] text-caption">{line.detail}</p>}
              </div>
              <span className="sr-only">
                {line.status === 'pass' ? 'Good' : line.status === 'warn' ? 'Warning' : 'Note'}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-3">{actions}</div>
    </div>
  )
}
