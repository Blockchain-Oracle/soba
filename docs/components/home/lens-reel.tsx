'use client'

import { useEffect, useState } from 'react'
import { GestureCap } from '@/components/lens'

/*
 * The hero's lens, playing on its own clock like the landing: real Lens 3.0 frames (Even Hub simulator, sample
 * account), one after another, each with the gesture that leads to the next. Reduced motion holds the first.
 */

const REEL = [
  {
    src: '/lens/overview.png',
    label: 'Home',
    gesture: 'Tap',
    does: 'open Hyperliquid',
    alt: 'Home: every app with its value and today +12.4K in dot digits',
  },
  {
    src: '/lens/needs-you.png',
    label: 'Needs you',
    gesture: 'Tap',
    does: 'open BTC short',
    alt: 'Needs you: four positions ordered by distance to liquidation, BTC short 40x with no stop selected',
  },
  {
    src: '/lens/chart.png',
    label: 'Detail',
    gesture: 'Tap',
    does: 'actions',
    alt: 'BTC short 40x on Binance with the last hour charted and mark, size, P/L, to liquidation',
  },
  {
    src: '/lens/review-close.png',
    label: 'Read-back',
    gesture: 'Tap',
    does: 'send',
    alt: 'Review close ETH short: 50% selected, size 6,984 to 3,492 ETH, not sent',
  },
  {
    src: '/lens/liquidation.png',
    label: 'Alert',
    gesture: 'Double-tap',
    does: 'back',
    alt: 'Liquidation alert: ETH short 25x 4.8% from liquidation, Done and View position',
  },
  {
    src: '/lens/while-away.png',
    label: 'While away',
    gesture: 'Tap',
    does: 'activity',
    alt: 'While away: the time in dot digits and what happened since you looked',
  },
] as const

const STEP_MS = 3400

export function LensReel() {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setI((n) => (n + 1) % REEL.length), STEP_MS)
    return () => clearInterval(t)
  }, [])
  const now = REEL[i] ?? REEL[0]
  return (
    <div className="w-full">
      <div className="mb-3 flex items-center justify-between">
        <span className="label-mono text-lit">On the lens · {now.label}</span>
        <span className="flex gap-1.5" aria-hidden>
          {REEL.map((f, n) => (
            <span
              key={f.src}
              className={`h-1 rounded-full transition-all duration-500 ${n === i ? 'w-5 bg-lit' : 'w-1.5 bg-fd-foreground/15'}`}
            />
          ))}
        </span>
      </div>
      <div
        className="relative overflow-hidden rounded-[20px] bg-lens-ground p-[2.4%]"
        style={{ boxShadow: 'var(--lens-glow)' }}
      >
        <div className="relative aspect-[2/1] w-full">
          {REEL.map((f, n) => (
            // biome-ignore lint/performance/noImgElement: a static export; the frames are pre-sized
            <img
              key={f.src}
              src={f.src}
              alt={n === i ? f.alt : ''}
              aria-hidden={n !== i}
              loading={n === 0 ? 'eager' : 'lazy'}
              className={`absolute inset-0 h-full w-full mix-blend-screen transition-opacity duration-700 ${n === i ? 'opacity-100' : 'opacity-0'}`}
              style={{ filter: 'drop-shadow(0 0 6px rgb(125 255 180 / 0.4))' }}
            />
          ))}
        </div>
        <div aria-hidden className="lens-scan pointer-events-none absolute inset-0 opacity-60" />
      </div>
      <div className="mt-3 flex items-center gap-2 text-[13px] text-fd-muted-foreground">
        <GestureCap gesture={now.gesture}>{now.does}</GestureCap>
        <span>Lens 3.0 · Even Hub simulator · sample account</span>
      </div>
    </div>
  )
}
