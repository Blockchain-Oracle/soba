'use client'

import { Pause, Play } from 'lucide-react'
import type { LensRotation } from '@/lib/use-lens-rotation'
import { cn } from '@/lib/utils'

/**
 * Pause or pick a card on a turning lens: a play/pause button and one dot per
 * card. Every target is 44px; the dots stay small to look at.
 */
export function LensControls({
  rotation,
  labels,
  className,
}: {
  rotation: LensRotation
  /** What each card is, e.g. "your session", for the dots' names. */
  labels: string[]
  className?: string
}) {
  if (rotation.count < 2) return null
  const { index, paused } = rotation
  return (
    <fieldset
      aria-label="Lens cards"
      className={cn('m-0 flex items-center justify-center border-0 p-0', className)}
    >
      <button
        type="button"
        onClick={() => rotation.setPaused(!paused)}
        aria-label={paused ? 'Play the lens' : 'Pause the lens'}
        className="grid size-11 place-items-center rounded-[12px] text-on-stage-dim transition-colors hover:bg-white/10 hover:text-on-stage"
      >
        {paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
      </button>
      {labels.slice(0, rotation.count).map((label, i) => (
        <button
          key={label}
          type="button"
          onClick={() => rotation.go(i)}
          aria-label={`Show ${label}`}
          aria-current={i === index ? 'true' : undefined}
          className="group grid h-11 w-8 place-items-center"
        >
          <span
            aria-hidden
            className={cn(
              'h-1.5 rounded-full transition-all duration-300',
              i === index ? 'w-5 bg-lens' : 'w-1.5 bg-white/35 group-hover:bg-white/60',
            )}
          />
        </button>
      ))}
    </fieldset>
  )
}
