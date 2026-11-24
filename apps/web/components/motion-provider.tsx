'use client'

import { MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'

/** Movement (slides, tilts, scale) is skipped for visitors who ask for less motion; fades remain. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}
