import { BRIGHTNESS, DISPLAY, type GlassView, LENS_ICON, type Tone } from '@soba/core'
import type { Framebuffer } from 'g2-kit/core'
import { lensSafe } from './index'
import type { Measure } from './measure'
import { imageSlots, imagesKey, lensImages } from './pictures'

/**
 * Lens 3.0's frame plan (plan R7, Part A): exactly what goes on the 576×288
 * display, as the SDK's containers. Text boxes (at most 8, one capturing
 * input, some outlined) and images (at most 4, each at most 288×144, drawn
 * lazily on the g2-kit framebuffer).
 *
 * The glasses send a plan to the firmware and the website paints the same plan
 * on a canvas, so the mirror, the 3D pair and the landing show the wearer's
 * pixels. Today's screens are the classic plan (`classicFrame`). The new
 * templates (`templates.ts`) are other plans for the same views.
 */

export interface Box {
  id: number
  name: string
  x: number
  y: number
  width: number
  height: number
}

/** A text box's outline: width in px, grey level 0–15, corner radius in px. */
export interface Border {
  width: number
  color: number
  radius: number
}

export interface FrameText extends Box {
  /** Already lens-safe and fitted to the box; may hold several lines ("\n"). */
  content: string
  /** SDK textColor, 0–4. */
  brightness: number
  border?: Border
}

export interface FrameImage extends Box {
  /** What the image shows, as data: the same key, the same pixels (it isn't sent again). */
  key: string
  draw: () => Framebuffer
}

export interface LensFrame {
  texts: FrameText[]
  images: FrameImage[]
  /** Changes only when a box is added, moved, resized or re-outlined: that's a new page (a rebuild). */
  geometry: string
  /** Changes only when the images' content does: they're resent only then. */
  imagesKey: string
  /** The template fell back (or images were refused): the lens shows the view's text twin. */
  textOnly?: boolean
}

/** Inner padding of every text box (the firmware's paddingLength). */
export const PAD = 4
/** A box one firmware line tall; anything under 27 + 2·PAD shows a scroll bar. */
export const LINE_BOX = DISPLAY.lineHeightPx + PAD * 2 + 4
/** The box that names the screen, and the one that takes the wearer's gestures (the hint). */
export const HEADER_ID = 1
export const CAPTURE_ID = 7
/** Image containers are numbered from here, after the text boxes. */
export const IMAGE_ID = 10

const HEADER_RIGHT_W = 150
const GUTTER = 8
const BODY_TOP = LINE_BOX + 4
const HINT_TOP = DISPLAY.height - LINE_BOX

/** Today's frame: a header split left/right, four body lines and the hint. */
const CLASSIC = {
  headerLeft: {
    id: HEADER_ID,
    name: 'hdrL',
    x: 0,
    y: 0,
    width: DISPLAY.width - HEADER_RIGHT_W - GUTTER,
    height: LINE_BOX,
  },
  headerRight: {
    id: 2,
    name: 'hdrR',
    x: DISPLAY.width - HEADER_RIGHT_W,
    y: 0,
    width: HEADER_RIGHT_W,
    height: LINE_BOX,
  },
  body: [0, 1, 2, 3].map(
    (i): Box => ({
      id: 3 + i,
      name: `body${i}`,
      x: 0,
      y: BODY_TOP + i * LINE_BOX,
      width: DISPLAY.width,
      height: LINE_BOX,
    }),
  ),
  hint: { id: CAPTURE_ID, name: 'hint', x: 0, y: HINT_TOP, width: DISPLAY.width, height: LINE_BOX },
} as const

export const inner = (width: number) => width - PAD * 2
export const brightnessOf = (tone: Tone): number => BRIGHTNESS[tone]

/** Text that fits its box, with the firmware's own cut ("..."). */
export function fitText(m: Measure, text: string, width: number): string {
  return text ? m.truncate(lensSafe(text), inner(width)) : text
}

/** Right-aligned by padding with spaces, the firmware having no alignment. */
export function alignRight(m: Measure, text: string, width: number): string {
  const fitted = fitText(m, text, width)
  if (!fitted) return fitted
  const space = m.width(' ') || 6
  const spare = inner(width) - m.width(fitted)
  return ' '.repeat(Math.max(0, Math.floor(spare / space) - 1)) + fitted
}

/** Centred the same way. */
export function alignCenter(m: Measure, text: string, width: number): string {
  const fitted = fitText(m, text, width)
  if (!fitted) return fitted
  const space = m.width(' ') || 6
  const spare = inner(width) - m.width(fitted)
  return ' '.repeat(Math.max(0, Math.floor(spare / 2 / space))) + fitted
}

/**
 * A line with a column at its right edge (a Home row's sparkline, a value),
 * padded so every row's column ends at the same edge. The words always win:
 * when both don't fit, the column goes.
 */
export function withTrail(m: Measure, text: string, trail: string, width: number): string {
  const room = inner(width)
  const head = lensSafe(text)
  const tail = lensSafe(trail)
  const space = m.width(' ') || 6
  const spare = room - m.width(head) - m.width(tail)
  if (spare < space * 2) return m.truncate(head, room)
  return `${head}${' '.repeat(Math.max(2, Math.floor(spare / space) - 1))}${tail}`
}

/** The geometry key: same key, same page (text boxes, their outlines, and images). */
export function geometryOf(texts: Box[], images: Box[]): string {
  const t = texts.map((b) => {
    const border = (b as FrameText).border
    return `${b.id}:${b.x},${b.y},${b.width},${b.height}${border ? `,b${border.width}.${border.color}.${border.radius}` : ''}`
  })
  const i = images.map((b) => `${b.id}:${b.x},${b.y},${b.width},${b.height}`)
  return `${t.join(';')}|${i.join(';')}`
}

/** The view without its pictures: what the lens shows when the glasses refuse images. */
export function textOnlyView(view: GlassView): GlassView {
  const { picture: _p, icon: _i, textOnly, layout: _l, ...rest } = view
  return { ...rest, body: textOnly ?? view.body }
}

/** Today's frame for a view: classic text, Detail's chart band or an alert's icon. */
export function classicFrame(view: GlassView, m: Measure): LensFrame {
  const texts: FrameText[] = [
    { ...CLASSIC.headerLeft, content: lensSafe(view.headerLeft), brightness: BRIGHTNESS.dim },
    {
      ...CLASSIC.headerRight,
      content: alignRight(m, view.headerRight, CLASSIC.headerRight.width),
      brightness: view.freshness === 'live' ? BRIGHTNESS.dim : BRIGHTNESS.bright,
    },
  ]
  CLASSIC.body.forEach((box, i) => {
    const line = view.body[i]
    const besideIcon = view.icon && i < 2
    texts.push({
      ...box,
      content: line?.trail
        ? withTrail(m, line.text, line.trail, DISPLAY.width)
        : besideIcon
          ? m.truncate(lensSafe(line?.text ?? ''), inner(DISPLAY.width) - LENS_ICON.room)
          : lensSafe(line?.text ?? ''),
      brightness: brightnessOf(line?.tone ?? 'normal'),
    })
  })
  texts.push({ ...CLASSIC.hint, content: lensSafe(view.hint), brightness: BRIGHTNESS.dim })
  const tiles = imageSlots(view)
  let drawn: ReturnType<typeof lensImages> | null = null
  const key = imagesKey(view)
  const images: FrameImage[] = tiles.map((slot, i) => ({
    ...slot,
    id: IMAGE_ID + i,
    name: `img${i}`,
    key: `${key}#${i}`,
    draw: () => {
      drawn ??= lensImages(view)
      return drawn[i]!.fb
    },
  }))
  return { texts, images, geometry: geometryOf(texts, images), imagesKey: key }
}
