'use client'

import type { GlassView } from '@soba/core'
import { frameOf, lensMeasure } from '@soba/glass-format/frame'
import { type ReactNode, useEffect, useMemo, useRef } from 'react'
import { cn } from '@/lib/utils'
import { paintFrame } from './draw-frame'

/**
 * The Even G2 display, drawn the way the wearer sees it: 576×288 green light
 * floating on black. Every page that talks about the glasses shows this, live
 * or from real formatter output, never a mock-up. Lens 3.0: it paints the very
 * frame plan the glasses get (glass-format `frameOf`), so the website shows
 * the wearer's pixels: outlines, dot digits, rings and all.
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
  const canvas = useRef<HTMLCanvasElement>(null)
  const frame = useMemo(() => (view ? frameOf(view, lensMeasure) : null), [view])
  const spoken = view
    ? [view.headerLeft, view.headerRight, ...view.body.map((l) => l.text), view.hint]
        .filter(Boolean)
        .join('. ')
    : undefined

  useEffect(() => {
    const el = canvas.current
    if (!el || !frame) return
    const paint = () => {
      const width = el.clientWidth
      if (!width) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      el.width = Math.round(width * dpr)
      el.height = Math.round((width / 2) * dpr)
      const ctx = el.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, el.width, el.height)
      // The theme decides the light: phosphor on black glass, or deep green in daylight.
      const css = getComputedStyle(el)
      const rgb = css.getPropertyValue('--soba-lens-rgb').trim().split(/\s+/).map(Number)
      const glow = Number(css.getPropertyValue('--soba-lens-glow')) || 0
      paintFrame(ctx, frame, {
        scale: el.width / 576,
        glow: light ? 0 : glow,
        ...(rgb.length === 3 && rgb.every(Number.isFinite) ? { rgb: rgb as [number, number, number] } : {}),
      })
    }
    paint()
    const ro = new ResizeObserver(paint)
    ro.observe(el)
    void document.fonts?.ready.then(paint)
    window.addEventListener('soba-theme', paint)
    return () => {
      ro.disconnect()
      window.removeEventListener('soba-theme', paint)
    }
  }, [frame, light])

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
          className={cn('relative aspect-[2/1] w-full overflow-hidden', !light && 'bg-lens-screen')}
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
          {frame && (
            <canvas
              ref={canvas}
              key={frame.geometry}
              aria-hidden
              className="absolute inset-0 size-full animate-[lens-refresh_220ms_ease-out]"
            />
          )}
          {!view && (
            <div className="absolute inset-0 flex items-center justify-center px-[6cqw] text-center text-[3.2cqw] text-lens-dim [container-type:inline-size]">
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
