'use client'

import { DISPLAY, type GlassView } from '@soba/core'
import { imagesKey, lensImages, tileRgba } from '@soba/glass-format/pictures'
import { useEffect, useRef } from 'react'

type Imaged = Pick<GlassView, 'picture' | 'icon'>

/**
 * The lens's images on the website: the very tiles the glasses get (g2-kit,
 * from the view's numbers), painted as green light where the glasses put them:
 * Detail's chart in the band under the first two lines, an alert's icon beside them.
 */
export function LensImagesLayer({ view }: { view: Imaged }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(view)
  latest.current = view
  const key = imagesKey(view)
  // biome-ignore lint/correctness/useExhaustiveDependencies: repaint only when the images change (the key), not on every tick's new view object
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) paintImages(ctx, latest.current)
  }, [key])
  return (
    <canvas
      ref={canvas}
      width={DISPLAY.width}
      height={DISPLAY.height}
      aria-hidden
      className="pointer-events-none absolute inset-0 size-full [image-rendering:pixelated]"
    />
  )
}

/** Paint a view's images at 1:1 into a 576×288 context (cleared first), where the glasses put them. */
export function paintImages(ctx: CanvasRenderingContext2D, view: Imaged): void {
  ctx.clearRect(0, 0, DISPLAY.width, DISPLAY.height)
  for (const tile of lensImages(view)) {
    ctx.putImageData(new ImageData(tileRgba(tile), tile.width, tile.height), tile.x, tile.y)
  }
}
