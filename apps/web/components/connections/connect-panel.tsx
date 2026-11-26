'use client'

import { VENUES, type VenueId } from '@soba/core'
import { AlertTriangle, Check, Info, X } from 'lucide-react'
import Image from 'next/image'
import type { ReactNode } from 'react'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useFocusOnMount } from '@/lib/use-focus-on-mount'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'
import { keepOpenForWalletPicker } from '@/lib/wallet-picker'

/**
 * Connecting happens in its own focused rounded-lg bg-surface shadow-sm (Visitors' "Connect Stripe"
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
      {logo && <Image src={logo} alt="" width={40} height={40} className="size-10 rounded-sm" />}
      <div className="text-left">
        <p className="text-2xl leading-tight font-bold tracking-[-0.02em] text-ink">Connect {info.name}</p>
        <p className="text-md text-muted-ink">{info.blurb}</p>
      </div>
    </div>
  )

  if (desktop) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto border-hairline bg-surface p-0 sm:max-w-[560px]"
          {...keepOpenForWalletPicker}
        >
          <SheetHeader className="sticky top-0 z-10 border-b border-hairline bg-surface/95 p-6 pr-16 backdrop-blur">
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
      <DrawerContent
        className="max-h-[94dvh] rounded-t-xl border-none bg-surface"
        {...keepOpenForWalletPicker}
      >
        <DrawerHeader className="flex-row items-start justify-between gap-3 border-b border-hairline px-5 pb-4">
          <div className="min-w-0">
            <DrawerTitle asChild>{header ?? <span />}</DrawerTitle>
            <DrawerDescription className="sr-only">{info?.connectWith}</DrawerDescription>
          </div>
          <DrawerClose
            aria-label="Close"
            className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-ink hover:bg-control hover:text-ink"
          >
            <X className="size-5" strokeWidth={1.75} aria-hidden />
          </DrawerClose>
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
  // The flow just finished: say so by moving focus to the result.
  const heading = useFocusOnMount<HTMLHeadingElement>(true)
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <span className="flex size-11 items-center justify-center rounded-full bg-accent text-on-accent">
          <Check aria-hidden className="size-5" />
        </span>
        <div>
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-2xl font-bold tracking-[-0.02em] text-ink outline-none"
          >
            {title}
          </h2>
          {accountRef && <p className="mt-1 font-mono text-sm text-muted-ink">{accountRef}</p>}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium text-muted-ink">What the exchange reported</p>
        <ul className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline">
          {report.map((line) => (
            <li key={line.label} className="flex items-start gap-3 px-4 py-3">
              <span
                className={cn(
                  'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full',
                  line.status === 'pass' && 'bg-accent/15 text-accent-ink',
                  line.status === 'warn' && 'bg-warn/15 text-warn',
                  line.status === 'info' && 'bg-control text-muted-ink',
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
                <p className="text-base text-ink">{line.label}</p>
                {line.detail && <p className="text-md text-muted-ink">{line.detail}</p>}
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
