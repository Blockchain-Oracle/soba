import { DISPLAY } from '@soba/core'
import { type LensFrame, lensMeasure, PAD } from '@soba/glass-format/frame'
import { SCENE } from '@/components/glasses/scene-palette'

/**
 * Paints a Lens 3.0 frame plan on a canvas, the way the G2 draws it: the same
 * boxes, outlines and images the glasses get (glass-format `frameOf`), as
 * green light. Text is set in the lens face and stretched to the firmware's
 * own width for each line, so every column, cut and right-aligned value lands
 * on the glasses' pixel.
 */

/** SDK textColor 0–4 as light. */
const TEXT_ALPHA = [0, 0.4, 0.6, 0.84, 1] as const
/** Firmware font: 27 px lines, baseline about 20 px down. */
const LINE = DISPLAY.lineHeightPx
const BASELINE = 20
const FONT_PX = 21

export interface PaintOptions {
  /** Canvas pixels per lens pixel. */
  scale: number
  /** The light's colour (the G2 phosphor by default). */
  rgb?: readonly [number, number, number]
  /** Lift the dimmest text (over a bright photograph the G2's dark green vanishes). */
  lift?: number
  /** A glow around lit text and lines (after dusk on the landing). */
  glow?: number
}

let fontFamily: string | null = null
function lensFamily(): string {
  if (fontFamily) return fontFamily
  const fromVar =
    typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--font-lens').trim()
      : ''
  fontFamily = `${fromVar || '"Public Sans"'}, system-ui, sans-serif`
  return fontFamily
}

const imageCache = new WeakMap<object, HTMLCanvasElement>()

function imageCanvas(
  fb: { width: number; height: number; data: Uint8Array },
  rgb: readonly [number, number, number],
) {
  const hit = imageCache.get(fb)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = fb.width
  c.height = fb.height
  const ctx = c.getContext('2d')
  if (ctx) {
    const data = new ImageData(fb.width, fb.height)
    for (let i = 0; i < fb.data.length; i++) {
      data.data[i * 4] = rgb[0]
      data.data[i * 4 + 1] = rgb[1]
      data.data[i * 4 + 2] = rgb[2]
      data.data[i * 4 + 3] = (fb.data[i] ?? 0) * 17
    }
    ctx.putImageData(data, 0, 0)
  }
  imageCache.set(fb, c)
  return c
}

export function paintFrame(ctx: CanvasRenderingContext2D, frame: LensFrame, opts: PaintOptions): void {
  const { scale } = opts
  const rgb = opts.rgb ?? SCENE.phosphorRgb
  const lift = opts.lift ?? 0
  const color = (alpha: number) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(1, alpha)})`
  ctx.save()
  ctx.scale(scale, scale)
  // The canvas may be shared (the 3D texture draws its own words centred): every box starts at its left.
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 ${FONT_PX}px ${lensFamily()}`
  if (opts.glow) {
    ctx.shadowColor = color(0.7)
    ctx.shadowBlur = opts.glow
  }
  for (const box of frame.texts) {
    const bw = box.border?.width ?? 0
    if (box.border && bw > 0) {
      ctx.strokeStyle = color(box.border.color / 15 + lift * 0.3)
      ctx.lineWidth = bw
      ctx.beginPath()
      ctx.roundRect(box.x + bw / 2, box.y + bw / 2, box.width - bw, box.height - bw, box.border.radius)
      ctx.stroke()
    }
    ctx.fillStyle = color((TEXT_ALPHA[box.brightness] ?? 1) + (box.brightness <= 2 ? lift : 0))
    const x = box.x + PAD + bw
    const room = box.width - (PAD + bw) * 2
    box.content.split('\n').forEach((text, i) => {
      if (!text.trim()) return
      const y = box.y + PAD + bw + i * LINE + BASELINE
      if (y > box.y + box.height) return
      // The firmware's heavy and light rules (a countdown's bar): solid bars, as the glasses draw them.
      if (/^[━─]+$/.test(text)) {
        let cx = x
        for (const ch of text) {
          const w = lensMeasure.width(ch)
          if (ch === '━') ctx.fillRect(cx, y - 10, w, 5)
          else ctx.fillRect(cx, y - 8, w, 1.5)
          cx += w
        }
        return
      }
      const target = Math.min(lensMeasure.width(text), room)
      const natural = ctx.measureText(text).width || 1
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(Math.max(0.7, Math.min(1.3, target / natural)), 1)
      ctx.fillText(text, 0, 0)
      ctx.restore()
    })
  }
  ctx.shadowBlur = 0
  ctx.imageSmoothingEnabled = false
  for (const img of frame.images) {
    ctx.drawImage(imageCanvas(img.draw(), rgb), img.x, img.y, img.width, img.height)
  }
  ctx.restore()
}
