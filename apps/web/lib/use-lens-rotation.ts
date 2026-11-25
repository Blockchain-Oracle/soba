'use client'

import { useEffect, useState } from 'react'
import { usePrefersReducedMotion } from './use-media-query'

/** How long the lens shows each card before turning to the next. */
export const LENS_DWELL_MS = 4_500

export interface LensRotation {
  index: number
  count: number
  paused: boolean
  setPaused: (paused: boolean) => void
  /** Show one card and stop there, so it can be read. */
  go: (index: number) => void
}

/**
 * A lens that turns through a few cards on its own, with a way to stop it
 * (WCAG 2.2.2). It starts still for people who ask for less motion.
 */
export function useLensRotation(count: number, dwellMs = LENS_DWELL_MS): LensRotation {
  const reduced = usePrefersReducedMotion()
  const [choice, setChoice] = useState<boolean | null>(null)
  const paused = choice ?? reduced
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (count < 2 || paused) return
    const timer = setInterval(() => setStep((s) => s + 1), dwellMs)
    return () => clearInterval(timer)
  }, [count, paused, dwellMs])

  return {
    index: count ? step % count : 0,
    count,
    paused,
    setPaused: setChoice,
    go: (index) => {
      setStep(index)
      setChoice(true)
    },
  }
}
