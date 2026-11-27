import {
  ImageContainerProperty,
  MenuContainerProperty,
  MenuItemProperty,
  TextContainerProperty,
} from '@evenrealities/even_hub_sdk'
import { getTextWidth, pxTruncate } from '@evenrealities/pretext'
import { DISPLAY, type LensAccess, lensMenu, type MenuState } from '@soba/core'
import { type FitFn, lensSafe, type WrapFn } from '@soba/glass-format'
import {
  CAPTURE_ID,
  classicFrame,
  type FrameImage,
  type FrameText,
  type Measure,
  PAD,
} from '@soba/glass-format/frame'

/**
 * The glasses' side of Lens 3.0's frame plan (glass-format `frame.ts` and
 * `templates.ts`): Even's own font metrics, and the plan's boxes as SDK
 * containers. Every screen is a plan: today's classic frame (a header, four
 * body lines, a hint) or one of the new templates. Most updates stay single
 * cheap textContainerUpgrades, because a plan's geometry only changes with the
 * screen or the selection.
 */

/** Even's pretext: the firmware's own widths and cuts. */
export const pretextMeasure: Measure = { width: getTextWidth, truncate: pxTruncate }

/** The classic frame's header box, for fitting header text before a view is built. */
const HEADER_LEFT_W = classicFrame(
  { headerLeft: '', headerRight: '', body: [], hint: '', freshness: 'live' },
  pretextMeasure,
).texts[0]!.width

const inner = (width: number) => width - PAD * 2

/** Pixel-accurate truncation with the official G2 font metrics. */
export const fitForGlasses: FitFn = (text, slot) => {
  if (!text) return text
  const width = slot === 'header' ? HEADER_LEFT_W : DISPLAY.width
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

export function textContainer(item: FrameText): TextContainerProperty {
  return new TextContainerProperty({
    xPosition: item.x,
    yPosition: item.y,
    width: item.width,
    height: item.height,
    borderWidth: item.border?.width ?? 0,
    borderColor: item.border?.color ?? 0,
    borderRadius: item.border?.radius ?? 0,
    paddingLength: PAD,
    containerID: item.id,
    containerName: item.name,
    // An empty string can be rejected; a single space renders as nothing.
    content: item.content || ' ',
    textColor: item.brightness,
    isEventCapture: item.id === CAPTURE_ID ? 1 : 0,
  })
}

export function imageContainer(item: FrameImage): ImageContainerProperty {
  return new ImageContainerProperty({
    xPosition: item.x,
    yPosition: item.y,
    width: item.width,
    height: item.height,
    containerID: item.id,
    containerName: item.name,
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
