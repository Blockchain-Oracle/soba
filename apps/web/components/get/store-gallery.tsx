'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { STORE_SCREENS } from '@/lib/store-screens'
import { cn } from '@/lib/utils'

const EVERY_MS = 3200

/**
 * The store gallery: green lens light on black glass, one screen at a time,
 * playing by itself (it pauses while you point at it or pick a screen).
 */
export function StoreGallery({ className }: { className?: string }) {
  const [at, setAt] = useState(0)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const timer = setInterval(() => setAt((i) => (i + 1) % STORE_SCREENS.length), EVERY_MS)
    return () => clearInterval(timer)
  }, [paused])
  const swipeFrom = useRef<number | null>(null)
  const go = (i: number) => setAt((i + STORE_SCREENS.length) % STORE_SCREENS.length)
  const screen = STORE_SCREENS[at] ?? STORE_SCREENS[0]

  return (
    <figure
      className={cn('flex flex-col gap-4', className)}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="Sōba's screens on Even Hub"
    >
      <div
        onTouchStart={(e) => {
          swipeFrom.current = e.touches[0]?.clientX ?? null
        }}
        onTouchEnd={(e) => {
          const to = e.changedTouches[0]?.clientX
          const from = swipeFrom.current
          if (from !== null && to !== undefined && Math.abs(to - from) > 40) go(at + (to < from ? 1 : -1))
          swipeFrom.current = null
        }}
        className="relative overflow-hidden rounded-[1.75rem] border border-white/8 bg-[#020403] p-[6%] shadow-[0_40px_120px_-40px_rgb(125_255_180_/_0.25)]"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_45%,rgb(125_255_180_/_0.10),transparent_70%)]"
        />
        <div className="relative aspect-[2/1]">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={screen.src}
              initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -8, filter: 'blur(4px)' }}
              transition={{ duration: 0.45, ease: [0.32, 0.72, 0, 1] }}
              className="absolute inset-0"
            >
              <Image
                src={screen.src}
                alt={screen.caption}
                fill
                sizes="(min-width: 1024px) 560px, 92vw"
                className="object-contain [filter:drop-shadow(0_0_10px_rgb(125_255_180_/_0.35))]"
                priority={at === 0}
              />
            </motion.div>
          </AnimatePresence>
        </div>
        <button
          type="button"
          aria-label="Previous screen"
          onClick={() => go(at - 1)}
          className="absolute top-1/2 left-3 hidden size-9 sm:inline-flex -translate-y-1/2 items-center justify-center rounded-full bg-white/6 text-white/70 transition-colors hover:bg-white/12 hover:text-white"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Next screen"
          onClick={() => go(at + 1)}
          className="absolute top-1/2 right-3 hidden size-9 sm:inline-flex -translate-y-1/2 items-center justify-center rounded-full bg-white/6 text-white/70 transition-colors hover:bg-white/12 hover:text-white"
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <figcaption className="flex items-center justify-between gap-4 px-1">
        <span aria-live="polite" className="text-sm text-on-stage">
          {screen.caption}
        </span>
        <span className="flex items-center gap-1.5">
          {STORE_SCREENS.map((s, i) => (
            <button
              key={s.src}
              type="button"
              aria-label={`Screen ${i + 1}: ${s.caption}`}
              aria-current={i === at ? 'true' : undefined}
              onClick={() => go(i)}
              className={cn(
                'h-1.5 rounded-full transition-all duration-300',
                i === at ? 'w-5 bg-lens' : 'w-1.5 bg-white/20 hover:bg-white/40',
              )}
            />
          ))}
        </span>
      </figcaption>
    </figure>
  )
}
