'use client'

import type { GlassView } from '@soba/core'
import { useInView } from 'motion/react'
import dynamic from 'next/dynamic'
import { type ReactNode, useCallback, useRef, useState } from 'react'
import type { StagePose } from '@/components/glasses/glasses-stage'
import { Lens } from '@/components/lens/lens'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useAfterIdle } from '@/lib/use-after-idle'
import { useAfterInteraction } from '@/lib/use-after-interaction'
import { usePrefersReducedMotion } from '@/lib/use-media-query'
import { useWebGL } from '@/lib/use-webgl'
import { cn } from '@/lib/utils'

const GlassesStage = dynamic(() => import('@/components/glasses/glasses-stage'), {
  ssr: false,
  loading: () => <StageShade />,
})

const VIEWS = [
  { value: '3d', label: 'Glasses' },
  { value: 'flat', label: 'Flat' },
] as const

/**
 * What the glasses show, on a pair of glasses: the 3D stage where the browser
 * can draw it, the flat lens otherwise (no WebGL, or reduced motion). With
 * `flatSwitch`, people can switch to the flat lens to read exact text.
 */
export function GlassesDisplay({
  view,
  empty = [],
  label,
  pose = 'lens',
  shake = 0,
  flatSwitch = false,
  badge,
  stageClassName = 'aspect-[16/10] sm:aspect-[16/11]',
  captionClassName,
  className,
  waitForInteraction = false,
}: {
  view: GlassView | null
  empty?: string[]
  label?: ReactNode
  pose?: StagePose
  shake?: number
  flatSwitch?: boolean
  /** A small label inside the stage, top left (it stays visible when the caption is hidden). */
  badge?: ReactNode
  /** Replaces the stage's default aspect ratio. */
  stageClassName?: string
  captionClassName?: string
  className?: string
  /**
   * Show the flat lens until the visitor first moves, touches or scrolls, then
   * bring in the 3D glasses (used on the landing page, where nobody has asked
   * for anything yet and the 3D code is the heaviest thing on it).
   */
  waitForInteraction?: boolean
}) {
  const webgl = useWebGL()
  const reduced = usePrefersReducedMotion()
  const [mode, setMode] = useState<'3d' | 'flat'>('3d')
  const [stageReady, setStageReady] = useState(false)
  const markReady = useCallback(() => setStageReady(true), [])
  const idle = useAfterIdle()
  const interacted = useAfterInteraction()
  const stage = useRef<HTMLDivElement>(null)
  const onScreen = useInView(stage)
  const can3d = webgl !== false && !reduced
  const flatEmpty = empty.length
    ? empty.flatMap((line, i) => (i ? [<br key={`break-${line}`} />, line] : [line]))
    : undefined

  if (!can3d || mode === 'flat') {
    return (
      <div className={cn('flex flex-col gap-3', className)}>
        {can3d && flatSwitch && <ViewSwitch mode={mode} onChange={setMode} />}
        <Lens view={view} empty={flatEmpty} label={label} />
      </div>
    )
  }

  const spoken = view
    ? [view.headerLeft, view.headerRight, ...view.body.map((l) => l.text), view.hint]
        .filter(Boolean)
        .join('. ')
    : empty.join('. ')

  return (
    <figure className={cn('relative flex flex-col gap-3', className)}>
      {flatSwitch && <ViewSwitch mode={mode} onChange={setMode} />}
      <div
        ref={stage}
        role="img"
        aria-label={spoken ? `Glasses display: ${spoken}` : 'Glasses display'}
        className={cn(
          'relative w-full overflow-hidden bg-canvas [mask-image:radial-gradient(ellipse_72%_70%_at_50%_50%,#000_58%,transparent_100%)]',
          stageClassName,
        )}
      >
        {/* Until the 3D glasses are drawn: the same live text on the flat lens (never a dark void). */}
        {!stageReady &&
          (view ? (
            <div className="absolute inset-0 flex items-center justify-center px-[14%]">
              <Lens view={view} bare className="w-full max-w-[560px]" />
            </div>
          ) : (
            <StageShade />
          ))}
        {webgl && idle && (interacted || !waitForInteraction) && (
          <div
            className={cn(
              'absolute inset-0 transition-opacity duration-700',
              stageReady ? 'opacity-100' : 'opacity-0',
            )}
          >
            <GlassesStage
              view={view}
              empty={empty}
              pose={pose}
              shake={shake}
              active={onScreen}
              onReady={markReady}
            />
          </div>
        )}
        {/* A faint floor line under the glasses: the stage has a horizon, not a void. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-[radial-gradient(ellipse_at_50%_100%,rgba(52,213,154,0.10),transparent_70%)]"
        />
      </div>
      {badge && (
        <p className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 text-sm font-medium text-lens">
          {badge}
        </p>
      )}
      {label && (
        <figcaption className={cn('flex items-center gap-2 text-sm text-muted-ink', captionClassName)}>
          {label}
        </figcaption>
      )}
    </figure>
  )
}

function ViewSwitch({ mode, onChange }: { mode: '3d' | 'flat'; onChange: (mode: '3d' | 'flat') => void }) {
  return (
    <SegmentedControl
      label="How to show the display"
      size="sm"
      options={VIEWS}
      value={mode}
      onChange={(value) => onChange(value as '3d' | 'flat')}
      className="self-end"
    />
  )
}

/** While the 3D code loads: the dark stage with a soft phosphor glow, never a blank box. */
function StageShade() {
  return (
    <div
      aria-hidden
      className="absolute inset-0 animate-pulse bg-[radial-gradient(ellipse_at_60%_50%,rgba(125,255,180,0.08),transparent_60%)]"
    />
  )
}
