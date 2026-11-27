'use client'

import type { GlassView } from '@soba/core'
import { cn } from '@/lib/utils'
import { Lens } from './lens'

/** How the lens's light sits around it: as the link page's (calm, waiting, done, warm on a problem). */
export type StageLight = 'idle' | 'typing' | 'checking' | 'done' | 'error'

/**
 * The lens on a dark stage, its green light spilling onto the page (the link
 * page's look), for the pages that say where you are: loading, not found,
 * something broke. The words are on the lens, the way the glasses would say them.
 */
export function LensStage({
  view,
  light = 'idle',
  className,
}: {
  view: GlassView
  light?: StageLight
  className?: string
}) {
  return (
    <div className={cn('relative w-full', className)}>
      <span aria-hidden className="link-aura" data-state={light} />
      <Lens view={view} className="relative" />
    </div>
  )
}
