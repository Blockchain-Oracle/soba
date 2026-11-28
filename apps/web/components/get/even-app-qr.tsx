'use client'

import { BrandQR } from '@/components/kit/qr'
import { SITE_ORIGIN } from '@/lib/config'
import { cn } from '@/lib/utils'

/** A QR that opens the Even Realities app in the scanning phone's own store (via /get/app). */
export function EvenAppQR({ className }: { className?: string }) {
  return (
    <BrandQR
      value={`${SITE_ORIGIN}/get/app`}
      label="QR code that opens the Even Realities app in your phone's app store"
      className={cn('rounded-xl p-2.5', className)}
    />
  )
}
