import {
  ImageContainerProperty,
  MenuContainerProperty,
  MenuItemProperty,
  TextContainerProperty,
} from '@evenrealities/even_hub_sdk'
import { getTextWidth, pxTruncate } from '@evenrealities/pretext'
import {
  BRIGHTNESS,
  DISPLAY,
  type GlassView,
  LENS_ICON,
  type LensAccess,
  lensMenu,
  type MenuState,
  type Tone,
} from '@soba/core'
import { type FitFn, lensSafe, type WrapFn } from '@soba/glass-format'
import { imageSlots } from '@soba/glass-format/pictures'

/**
 * Fixed frame for every screen: a header line (title · mode on the left, age
 * or status on the right), four body lines and a hint line. Every line is its
 * own text container so it can have its own brightness, and the geometry never
 * changes, so most updates are a single cheap textContainerUpgrade instead of
 * a full rebuild. 7 text containers, under the SDK limit of 8.
 */

export interface Slot {
  id: number
  name: string
  x: number
  y: number
  width: number
  height: number
}

const PAD = 4
/** Firmware line height is 27px; a container shorter than 27 + 2·PAD shows a scroll bar. */
const LINE_H = DISPLAY.lineHeightPx + PAD * 2 + 4
const HEADER_RIGHT_W = 150
const GUTTER = 8
const BODY_TOP = LINE_H + 4
const HINT_TOP = DISPLAY.height - LINE_H

export const SLOTS = {
  headerLeft: {
    id: 1,
    name: 'hdrL',
    x: 0,
    y: 0,
    width: DISPLAY.width - HEADER_RIGHT_W - GUTTER,
    height: LINE_H,
  },
  headerRight: {
    id: 2,
    name: 'hdrR',
    x: DISPLAY.width - HEADER_RIGHT_W,
    y: 0,
    width: HEADER_RIGHT_W,
    height: LINE_H,
  },
  body: [0, 1, 2, 3].map(
    (i): Slot => ({
      id: 3 + i,
      name: `body${i}`,
      x: 0,
      y: BODY_TOP + i * LINE_H,
      width: DISPLAY.width,
      height: LINE_H,
    }),
  ),
  hint: { id: 7, name: 'hint', x: 0, y: HINT_TOP, width: DISPLAY.width, height: LINE_H },
} as const

/**
 * A view's image containers (Lens 2.0 pictures): Detail's chart as two tiles in
 * the band under the first two lines, or an alert's icon beside them. Only pages
 * with images declare them: an image container covers whatever text is under it.
 */
export function imageSlotsFor(view: GlassView): Slot[] {
  return imageSlots(view).map((s, i) => ({ ...s, id: 8 + i, name: `img${i}` }))
}

export function imageContainers(slots: Slot[]): ImageContainerProperty[] {
  return slots.map(
    (slot) =>
      new ImageContainerProperty({
        xPosition: slot.x,
        yPosition: slot.y,
        width: slot.width,
        height: slot.height,
        containerID: slot.id,
        containerName: slot.name,
      }),
  )
}

/**
 * The container that receives taps, swipes and long-presses for the whole page:
 * the hint line, always one short line. (On the first body line, the simulator
 * drew a scroll bar beside it whenever a page had image containers.)
 */
export const CAPTURE_SLOT_ID = SLOTS.hint.id

const inner = (width: number) => width - PAD * 2

/** Pixel-accurate truncation with the official G2 font metrics. */
export const fitForGlasses: FitFn = (text, slot) => {
  if (!text) return text
  const width = slot === 'header' ? SLOTS.headerLeft.width : DISPLAY.width
  return pxTruncate(lensSafe(text), inner(width))
}

/** Word-wraps to the lens width with the real font metrics (the voice caption). */
export const wrapForGlasses: WrapFn = (text) => {
  const max = inner(DISPLAY.width)
  const lines: string[] = []
  let line = ''
  for (const word of lensSafe(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (line && getTextWidth(next) > max) {
      lines.push(line)
      line = pxTruncate(word, max)
    } else {
      line = getTextWidth(next) > max ? pxTruncate(next, max) : next
    }
  }
  if (line) lines.push(line)
  return lines
}

export interface SlotContent {
  slot: Slot
  content: string
  brightness: number
}

const toneToBrightness = (tone: Tone): number => BRIGHTNESS[tone]

/** Every string the firmware draws goes through this, whatever built it. */
const safe = (text: string): string => lensSafe(text)

const SPACE_PX = getTextWidth(' ') || 6

/**
 * The firmware has no text alignment, and moving the container would force a
 * full rebuild, so right-align by padding with spaces measured in real pixels.
 */
function alignRight(text: string, width: number): string {
  const fitted = pxTruncate(lensSafe(text), inner(width))
  if (!fitted) return fitted
  const spare = inner(width) - getTextWidth(fitted)
  const spaces = Math.max(0, Math.floor(spare / SPACE_PX) - 1)
  return ' '.repeat(spaces) + fitted
}

/**
 * A line with a right-hand column (a Home row's sparkline), padded with spaces
 * measured in real pixels so every row's column ends at the same edge. The
 * words always win: when the whole row doesn't fit, the sparkline goes and
 * the text stays whole (final spec, "Display and wording contract").
 */
function withTrail(text: string, trail: string): string {
  const room = inner(DISPLAY.width)
  const head = lensSafe(text)
  const tail = lensSafe(trail)
  const spare = room - getTextWidth(head) - getTextWidth(tail)
  if (spare < SPACE_PX * 2) return pxTruncate(head, room)
  const spaces = Math.max(2, Math.floor(spare / SPACE_PX) - 1)
  return `${head}${' '.repeat(spaces)}${tail}`
}

/** What each container should show for this view. */
export function slotContents(view: GlassView): SlotContent[] {
  const contents: SlotContent[] = [
    { slot: SLOTS.headerLeft, content: safe(view.headerLeft), brightness: BRIGHTNESS.dim },
    {
      slot: SLOTS.headerRight,
      content: alignRight(view.headerRight, HEADER_RIGHT_W),
      brightness: view.freshness === 'live' ? BRIGHTNESS.dim : BRIGHTNESS.bright,
    },
  ]
  SLOTS.body.forEach((slot, i) => {
    const line = view.body[i]
    // An alert's icon sits at the right of the first two lines: they stop short of it.
    const besideIcon = view.icon && i < 2
    contents.push({
      slot,
      content: line?.trail
        ? withTrail(line.text, line.trail)
        : besideIcon
          ? pxTruncate(safe(line?.text ?? ''), inner(DISPLAY.width) - LENS_ICON.room)
          : safe(line?.text ?? ''),
      brightness: toneToBrightness(line?.tone ?? 'normal'),
    })
  })
  contents.push({ slot: SLOTS.hint, content: safe(view.hint), brightness: BRIGHTNESS.dim })
  return contents
}

export function toContainer(item: SlotContent): TextContainerProperty {
  return new TextContainerProperty({
    xPosition: item.slot.x,
    yPosition: item.slot.y,
    width: item.slot.width,
    height: item.slot.height,
    borderWidth: 0,
    borderColor: 0,
    paddingLength: PAD,
    containerID: item.slot.id,
    containerName: item.slot.name,
    // An empty string can be rejected; a single space renders as nothing.
    content: item.content || ' ',
    textColor: item.brightness,
    isEventCapture: item.slot.id === CAPTURE_SLOT_ID ? 1 : 0,
  })
}

/** Who's wearing, and what the menu's switches say now. */
export interface LensMenu {
  access: LensAccess
  state: MenuState
}

/** The contextual menu must be re-sent on every create/rebuild or the OS clears it. */
export function menuObject(menu: LensMenu): MenuContainerProperty {
  return new MenuContainerProperty({
    menuItems: lensMenu(menu.access, menu.state).map(
      (item) => new MenuItemProperty({ itemID: item.id, itemName: lensSafe(item.label) }),
    ),
  })
}
