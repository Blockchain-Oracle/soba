'use client'

import { useEffect, useRef, useState } from 'react'
import { IPhoneMockup } from '@/components/devices/iphone-mockup'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

/** The iPhone 15 Pro frame's outer size (393 × 852 screen, 12 px bezel). */
const FRAME = { w: 417, h: 876 }

/**
 * The real Sōba app on a phone, in the sandbox: the website itself at phone
 * width (an iframe, so it lays out exactly as it does on a phone), signed in
 * as the same guest. Shortcuts made here run on the paper account and fire on
 * the glasses beside it.
 */
export function SandboxPhone({
  path = ROUTES.shortcuts,
  lit = false,
  maxHeight = FRAME.h,
  className,
}: {
  path?: string
  /** A story's next step happens here: the frame glows. */
  lit?: boolean
  maxHeight?: number
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.8)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(Math.min(1, el.clientWidth / FRAME.w, maxHeight / FRAME.h))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [maxHeight])

  return (
    <div ref={box} className={cn('flex w-full justify-center', className)}>
      <div
        className={cn(
          'relative overflow-hidden rounded-[64px] transition-shadow duration-500',
          lit && 'cue-ring',
        )}
        style={{ width: FRAME.w * scale, height: FRAME.h * scale }}
      >
        <IPhoneMockup model="15-pro" color="natural-titanium" scale={scale} safeArea screenBg="#0b1210">
          <iframe
            src={path}
            title="The Sōba app on a phone"
            loading="lazy"
            className="h-full w-full border-0 bg-canvas"
          />
        </IPhoneMockup>
      </div>
    </div>
  )
}
