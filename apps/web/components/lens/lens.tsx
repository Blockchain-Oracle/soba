'use client'

import type { GlassView } from '@soba/core'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { LensImagesLayer } from './lens-picture'

const toneClass = {
  bright: 'text-lens lens-glow',
  normal: 'text-lens/85',
  dim: 'text-lens-dim',
} as const

/**
 * The Even G2 display, drawn the way the wearer sees it: 576×288 green light
 * floating on black. Every page that talks about the glasses shows this, live
 * or from real formatter output, never a mock-up.
 */
export function Lens({
  view,
  empty,
  className,
  label,
  bare = false,
  light = false,
}: {
  view: GlassView | null
  /** Shown when there is nothing on the lens yet. */
  empty?: ReactNode
  className?: string
  /** Small mono caption under the frame. */
  label?: ReactNode
  /** Just the display, without the instrument frame (for stacked cards). */
  bare?: boolean
  /**
   * Only the light: no dark ground, scanlines or glow, for laying the lens onto
   * a rendered glass (the still's own lens is the ground).
   */
  light?: boolean
}) {
  const spoken = view
    ? [view.headerLeft, view.headerRight, ...view.body.map((l) => l.text), view.hint]
        .filter(Boolean)
        .join('. ')
    : undefined

  return (
    <figure className={cn('relative flex flex-col gap-3', className)}>
      <div className={cn('relative', !bare && 'p-[1.6%]')}>
        {/* Instrument corner ticks */}
        {(
          [
            'top-0 left-0 border-t border-l',
            'top-0 right-0 border-t border-r',
            'bottom-0 left-0 border-b border-l',
            'bottom-0 right-0 border-b border-r',
          ] as const
        ).map((pos) =>
          bare ? null : <span key={pos} aria-hidden className={cn('absolute size-3 border-outline', pos)} />,
        )}
        <div
          className={cn(
            'relative aspect-[2/1] w-full overflow-hidden [container-type:inline-size]',
            !light && 'bg-lens-ground',
          )}
          role="img"
          aria-label={spoken ? `Glasses display: ${spoken}` : 'Glasses display'}
        >
          {!light && (
            <>
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(125,255,180,0.07),transparent_70%)]"
              />
              <div aria-hidden className="lens-scanlines pointer-events-none absolute inset-0" />
            </>
          )}
          {view ? (
            <div
              key={`${view.headerLeft}|${view.headerRight}|${view.body.map((l) => `${l.text}${l.trail ?? ''}`).join('|')}`}
              aria-hidden
              className="absolute inset-0 flex animate-[lens-refresh_220ms_ease-out] flex-col px-[3.2cqw] py-[2.4cqw] font-sans text-[3.5cqw] leading-[1.42] tracking-normal"
            >
              <div className="flex justify-between gap-[2cqw]">
                <span className="truncate text-lens-dim">{view.headerLeft}</span>
                <span className={cn('shrink-0', view.freshness === 'live' ? 'text-lens-dim' : 'text-lens')}>
                  {view.headerRight}
                </span>
              </div>
              <div className="mt-[1.6cqw] flex flex-1 flex-col">
                {view.body.map((line, i) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: lens lines are positional
                    key={i}
                    className={cn(
                      'flex gap-[2cqw] whitespace-pre',
                      toneClass[line.tone],
                      // An alert's icon sits at the right of its first two lines.
                      view.icon && i < 2 && 'pr-[11cqw]',
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{line.text}</span>
                    {line.trail && <span className="shrink-0">{line.trail}</span>}
                  </span>
                ))}
              </div>
              <span className="truncate text-lens-dim">{view.hint}</span>
            </div>
          ) : null}
          {(view?.picture || view?.icon) && <LensImagesLayer view={view} />}
          {!view && (
            <div className="absolute inset-0 flex items-center justify-center px-[6cqw] text-center text-[3.2cqw] text-lens-dim">
              {empty ?? 'Waiting for your glasses…'}
            </div>
          )}
        </div>
      </div>
      {label && <figcaption className="flex items-center gap-2 text-sm text-muted-ink">{label}</figcaption>}
      <style>{`@keyframes lens-refresh{from{opacity:.35;filter:blur(.6px)}to{opacity:1;filter:none}}`}</style>
    </figure>
  )
}
