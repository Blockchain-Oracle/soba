'use client'

import type { GlassView } from '@soba/core'
import { useEffect, useRef, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { cn } from '@/lib/utils'

/** A point on the still, as a share of its width and height (0–1), top-left origin. */
type Point = readonly [number, number]
/** A display zone's corners on the still: top-left, top-right, bottom-right, bottom-left. */
export type Quad = readonly [Point, Point, Point, Point]

/** The lens is laid out at the G2's own size, then mapped onto the glass. */
const BASE = { width: 576, height: 288 }

/**
 * A rendered still of the pair (Blender, transparent) with the live lens laid
 * onto each display zone in CSS perspective (plan R5.7): the page's secondary
 * glasses cost an image, not a second WebGL canvas. The zones' corners come
 * from the render itself (`g2_model.py turntable` writes them per frame).
 */
export function GlassesStill({
  src,
  zones,
  aspect,
  view,
  empty,
  alt,
  className,
  eager = false,
}: {
  /** The still, without extension: `<src>.avif` and `<src>.webp` are served. */
  src: string
  zones: Quad[]
  /** The still's width / height. */
  aspect: number
  view: GlassView | null
  empty?: string
  alt: string
  className?: string
  eager?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={box} className={cn('relative w-full', className)} style={{ aspectRatio: aspect }}>
      <picture>
        <source srcSet={`${src}.avif`} type="image/avif" />
        <img
          src={`${src}.webp`}
          alt={alt}
          className="absolute inset-0 size-full select-none"
          // The render's floor shadow ends at the crop: its edges fade into the page.
          style={{
            maskImage:
              'linear-gradient(90deg,transparent,black 4%,black 96%,transparent),linear-gradient(180deg,black 78%,transparent)',
            maskComposite: 'intersect',
            WebkitMaskComposite: 'source-in',
          }}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
        />
      </picture>
      {size &&
        zones.map((quad, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: one zone per lens, fixed order
            key={i}
            aria-hidden={i > 0}
            className="pointer-events-none absolute top-0 left-0 origin-top-left"
            style={{
              width: BASE.width,
              height: BASE.height,
              transform: rectToQuad(BASE.width, BASE.height, quad, size.w, size.h),
            }}
          >
            <Lens view={view} empty={empty} bare light className="w-full" />
          </div>
        ))}
    </div>
  )
}

/**
 * The CSS matrix3d that maps a w×h box onto a quad (Heckbert's square-to-quad
 * projective map, scaled from the box): the lens lies on the glass in
 * perspective, the way the render sees it.
 */
export function rectToQuad(w: number, h: number, quad: Quad, W: number, H: number): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad.map(([x, y]) => [x * W, y * H] as const) as [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ]
  const sx = x0 - x1 + x2 - x3
  const sy = y0 - y1 + y2 - y3
  let g = 0
  let k = 0
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const dx1 = x1 - x2
    const dx2 = x3 - x2
    const dy1 = y1 - y2
    const dy2 = y3 - y2
    const den = dx1 * dy2 - dx2 * dy1
    g = (sx * dy2 - dx2 * sy) / den
    k = (dx1 * sy - sx * dy1) / den
  }
  const a = x1 - x0 + g * x1
  const b = x3 - x0 + k * x3
  const d = y1 - y0 + g * y1
  const e = y3 - y0 + k * y3
  // Column-major: x' = a·X/w + b·Y/h + x0, y' = d·X/w + e·Y/h + y0, w' = g·X/w + k·Y/h + 1.
  return `matrix3d(${[a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].join(',')})`
}
