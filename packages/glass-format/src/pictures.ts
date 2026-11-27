import { type CardChart, type GlassView, LENS_ICON, type LensIcon, PICTURE } from '@soba/core'
import {
  drawText,
  encodeTile,
  Framebuffer,
  fillTriangle,
  font5x7,
  line,
  polyline,
  textWidth,
} from 'g2-kit/core'
import type { IconDraw } from 'g2-kit/icons'
import * as icons from 'g2-kit/icons'

/**
 * Lens 2.0 pictures (plan §R5.4): the chart in Detail's band, drawn with
 * g2-kit (MIT) into a 4-bit framebuffer and cut into two 288-wide tiles for
 * the SDK's image containers. Pure, so the glasses (PNG bytes) and the website
 * (green pixels on a canvas) draw exactly the same picture from the same numbers.
 *
 * One style, picked by Abu from three (line, candles, big number): the line,
 * with entry, stop, target and liquidation drawn across it. A position shows
 * its last hour, a bet its last day.
 *
 * Levels far outside the price's range are pinned to the top or bottom edge
 * with an arrow, so a distant liquidation never squashes the line flat.
 */

export interface PictureTile {
  /** Where the tile sits on the 576×288 lens. */
  x: number
  y: number
  width: number
  height: number
  fb: Framebuffer
}

/** Ink levels (0 off … 15 full): the line bright, levels dimmer, labels in between. */
const INK = { line: 15, level: 6, label: 9, caption: 11, dim: 5 } as const
/** Room on the right for the level labels ("▲ entry 74.9K" fits in 88 px of the 5×7 font). */
const GUTTER = 90
const PAD = 4

/** Compact prices for labels: 96.4K · 3,061 · 182.4 · 0.412; cents for bets. */
function short(price: number, unit: CardChart['unit']): string {
  if (unit === 'cents') return `${Math.round(price * 100)}c`
  const abs = Math.abs(price)
  if (abs >= 100_000) return `${(price / 1000).toFixed(0)}K`
  if (abs >= 10_000) return `${(price / 1000).toFixed(1)}K`
  if (abs >= 1_000) return price.toFixed(0)
  if (abs >= 100) return price.toFixed(1)
  if (abs >= 1) return price.toFixed(2)
  return price.toPrecision(3)
}

interface Scale {
  lo: number
  hi: number
  y: (price: number) => number
}

/**
 * The smallest move a chart's full height stands for, so noise stays flat: a
 * coin ticking 0.1% in an hour, or a bet trading 98c to 99c, isn't a swing.
 */
const MIN_SPAN = { usd: 0.004, cents: 0.04 } as const

/** A price scale over the line's own range (plus nearby levels), with a little air. */
function scaleFor(
  values: number[],
  levels: CardChart['levels'],
  top: number,
  bottom: number,
  unit: CardChart['unit'],
): Scale {
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  const floor = unit === 'cents' ? MIN_SPAN.cents : Math.abs(hi) * MIN_SPAN.usd
  if (hi - lo < floor) {
    const mid = (hi + lo) / 2
    lo = mid - floor / 2
    hi = mid + floor / 2
    // A bet's price lives between 0c and 100c.
    if (unit === 'cents' && hi > 1) [lo, hi] = [1 - floor, 1]
    if (unit === 'cents' && lo < 0) [lo, hi] = [0, floor]
  }
  const span = Math.max(hi - lo, 1e-9)
  // A level close enough to read in context joins the range; a far one is pinned instead.
  for (const l of levels) {
    if (l.price >= lo - span * 0.8 && l.price <= hi + span * 0.8) {
      lo = Math.min(lo, l.price)
      hi = Math.max(hi, l.price)
    }
  }
  const air = (hi - lo || span) * 0.08
  lo -= air
  hi += air
  return { lo, hi, y: (p) => bottom - ((p - lo) / (hi - lo)) * (bottom - top) }
}

/** Entry, stop and liquidation across the plot, labelled in the gutter; far ones pinned with an arrow. */
function drawLevels(
  fb: Framebuffer,
  levels: CardChart['levels'],
  s: Scale,
  x0: number,
  x1: number,
  unit: CardChart['unit'],
) {
  const used: number[] = []
  for (const l of levels) {
    const inside = l.price >= s.lo && l.price <= s.hi
    const top = l.price > s.hi
    let y = inside ? Math.round(s.y(l.price)) : top ? PAD + 3 : PICTURE.height - PAD - 4
    // Labels never sit on top of each other.
    while (used.some((u) => Math.abs(u - y) < 9)) y += top || !inside ? (top ? 9 : -9) : 9
    used.push(y)
    if (inside) line(fb, x0, y, x1, y, INK.level, { dash: 'dashed' })
    const lx = x1 + 6
    if (!inside) {
      // ▲ above the chart, ▼ below it.
      const a = top
        ? [
            { x: lx, y: y + 3 },
            { x: lx + 6, y: y + 3 },
            { x: lx + 3, y: y - 2 },
          ]
        : [
            { x: lx, y: y - 3 },
            { x: lx + 6, y: y - 3 },
            { x: lx + 3, y: y + 2 },
          ]
      fillTriangle(fb, a[0]!, a[1]!, a[2]!, INK.label)
    }
    drawText(fb, `${l.label} ${short(l.price, unit)}`, inside ? lx : lx + 9, y - 3, {
      font: font5x7,
      level: INK.label,
    })
  }
}

/** Top left: what the chart covers, then its one line ("1h  liq 35% away · ~12 min"). */
function caption(fb: Framebuffer, chart: CardChart) {
  drawText(fb, chart.span, PAD, PAD, { font: font5x7, level: INK.dim })
  if (chart.caption) {
    drawText(fb, chart.caption, PAD + textWidth(chart.span, font5x7) + 10, PAD, {
      font: font5x7,
      level: INK.caption,
    })
  }
}

function drawLine(fb: Framebuffer, chart: CardChart) {
  const x0 = PAD
  const x1 = PICTURE.width - GUTTER
  const top = PAD + 12
  const bottom = PICTURE.height - PAD - 2
  const values = chart.closes
  if (values.length < 2) return
  const s = scaleFor(values, chart.levels, top, bottom, chart.unit)
  drawLevels(fb, chart.levels, s, x0, x1, chart.unit)
  const step = (x1 - x0) / (values.length - 1)
  polyline(
    fb,
    values.map((v, i) => ({ x: Math.round(x0 + i * step), y: Math.round(s.y(v)) })),
    INK.line,
    { width: 2 },
  )
  caption(fb, chart)
}

/** The eight G2 block glyphs, lowest to highest (all in the lens font, 20 px each). */
const BLOCKS = '▁▂▃▄▅▆▇█'
/** Glyphs in a Home row's sparkline. */
export const SPARK_GLYPHS = 8

/**
 * A chart as a text sparkline for a Home row: its closes in eight even steps,
 * each the last price of its step, on the same noise-flat scale as the chart
 * (a quiet hour stays a flat "▄▄▄▄▄▄▄▄").
 */
export function sparkText(chart: CardChart): string {
  const values = chart.closes
  if (values.length < 2) return ''
  const steps = Array.from(
    { length: SPARK_GLYPHS },
    (_, i) =>
      values[Math.round(((i + 1) * (values.length - 1)) / SPARK_GLYPHS)] ?? values[values.length - 1]!,
  )
  // Heights 0–8 floored into the eight glyphs, so the step's low and high reach ▁ and █ despite the air.
  const s = scaleFor(steps, [], BLOCKS.length, 0, chart.unit)
  return steps.map((v) => BLOCKS[Math.max(0, Math.min(BLOCKS.length - 1, Math.floor(s.y(v))))]).join('')
}

/** The picture, cut into the tiles the glasses take. */
export function drawPicture(chart: CardChart): PictureTile[] {
  const fb = new Framebuffer(PICTURE.width, PICTURE.height)
  drawLine(fb, chart)
  return [0, 1].map((i) => ({
    x: i * PICTURE.tileWidth,
    y: PICTURE.top,
    width: PICTURE.tileWidth,
    height: PICTURE.height,
    fb: fb.crop({ x: i * PICTURE.tileWidth, y: 0, w: PICTURE.tileWidth, h: PICTURE.height }),
  }))
}

/** A tile as the glasses take it: an 8-bit greyscale PNG (the format proven on G2 hardware). */
export function tilePng(tile: PictureTile): Uint8Array {
  return encodeTile(tile.fb, 'png')
}

/**
 * A tile as the website draws it: green light on transparent, RGBA for a
 * canvas's ImageData. `rgb` is the lens colour (default the G2 phosphor).
 */
export function tileRgba(
  tile: PictureTile,
  rgb: readonly [number, number, number] = [125, 255, 180],
): Uint8ClampedArray<ArrayBuffer> {
  const { data, width, height } = tile.fb
  const out = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i++) {
    const level = data[i] ?? 0
    out[i * 4] = rgb[0]
    out[i * 4 + 1] = rgb[1]
    out[i * 4 + 2] = rgb[2]
    out[i * 4 + 3] = level * 17
  }
  return out
}

/** g2-kit's drawn icon for each alert icon. */
const ICON_DRAW: Record<LensIcon, IconDraw> = {
  warning: icons.warning,
  up: icons.arrowUp,
  down: icons.arrowDown,
  bell: icons.bell,
  // A Result's mark: sent, waiting (or Sōba still checking), not sent.
  check: icons.check,
  clock: icons.clock,
  cross: icons.cross,
}

/** An alert's icon as one 48×48 tile, at the right of its first two lines. */
export function drawIcon(icon: LensIcon): PictureTile {
  const fb = new Framebuffer(LENS_ICON.size, LENS_ICON.size)
  ICON_DRAW[icon](fb, 0, 0, LENS_ICON.size, INK.line)
  return { x: LENS_ICON.x, y: LENS_ICON.y, width: LENS_ICON.size, height: LENS_ICON.size, fb }
}

/** What a view puts in images: Detail's chart, or an alert's icon. */
type Imaged = Pick<GlassView, 'picture' | 'icon'>

/** Where a view's images go, without drawing them (the glasses lay out the page from this). */
export function imageSlots(view: Imaged): { x: number; y: number; width: number; height: number }[] {
  if (view.picture)
    return [0, 1].map((i) => ({
      x: i * PICTURE.tileWidth,
      y: PICTURE.top,
      width: PICTURE.tileWidth,
      height: PICTURE.height,
    }))
  if (view.icon) return [{ x: LENS_ICON.x, y: LENS_ICON.y, width: LENS_ICON.size, height: LENS_ICON.size }]
  return []
}

/** A view's images, drawn, in the order of `imageSlots`. */
export function lensImages(view: Imaged): PictureTile[] {
  if (view.picture) return drawPicture(view.picture)
  if (view.icon) return [drawIcon(view.icon)]
  return []
}

/** A key that changes only when the images do: the glasses resend them only then. */
export function imagesKey(view: Imaged): string {
  return view.picture || view.icon ? JSON.stringify([view.picture ?? null, view.icon ?? null]) : ''
}
