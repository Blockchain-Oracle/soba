import type { LensIcon } from '@soba/core'
import {
  drawText,
  Framebuffer,
  fillSector,
  font8x12,
  font16x24,
  line,
  roundRect,
  strokeCircle,
  textWidth,
} from 'g2-kit/core'
import type { IconDraw } from 'g2-kit/icons'
import * as icons from 'g2-kit/icons'
import { LOGO_BITS } from './logos'

/**
 * Lens 3.0's pictures (plan R7, the pieces Abu picked): dot-matrix numbers,
 * bold titles, rings, bars, pills, outlined icons and app marks, drawn on the
 * g2-kit 4-bit framebuffer. Pure, so the glasses (PNG tiles) and the website
 * (green pixels) draw the same picture. Every piece fits one image container
 * (at most 288×144); bigger ones are cut into tiles by the template.
 */

/** Light levels, 0 (off) to 15 (full). */
export const INK = { full: 15, bright: 13, normal: 10, dim: 6, faint: 3 } as const

// ── Dot-matrix numbers (Books' "21", Weather's "17°", QuickList's clock) ────

/** 5×7 glyphs; each lit cell is drawn as 2×2 dots, the LED look of the Even watch face. */
const GLYPHS: Record<string, string[]> = {
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '−': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['.', '.', '.', '.', '.', '#', '#'],
  ':': ['.', '.', '#', '.', '#', '.', '.'],
  '%': ['##..#', '##.#.', '...#.', '..#..', '.#...', '.#.##', '#..##'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  k: ['#....', '#....', '#..#.', '#.#..', '##...', '#.#..', '#..#.'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  c: ['.....', '.....', '.###.', '#....', '#....', '#....', '.###.'],
  ' ': ['..', '..', '..', '..', '..', '..', '..'],
}

/** Width in px of `text` in dot digits of `cell` px per glyph cell. */
export function dotWidth(text: string, cell: number): number {
  let w = 0
  for (const ch of text) w += ((GLYPHS[ch]?.[0]?.length ?? 2) + 1) * cell
  return Math.max(0, w - cell)
}

/** The largest cell (≤ max) that fits `text` in `width` px. */
export function dotCell(text: string, width: number, max = 8): number {
  for (let cell = max; cell > 2; cell--) if (dotWidth(text, cell) <= width) return cell
  return 2
}

export function dotText(
  fb: Framebuffer,
  text: string,
  x: number,
  y: number,
  cell: number,
  level: number = INK.full,
) {
  // Large digits get the 2×2 LED dots; small ones a solid dot per cell, or the light gets too thin to read.
  const sub = cell >= 6 ? 2 : 1
  const step = cell / sub
  const dot = Math.max(1, Math.round(step) - 1)
  let cx = x
  for (const ch of text) {
    const g = GLYPHS[ch]
    const w = g?.[0]?.length ?? 2
    if (g)
      for (let r = 0; r < 7; r++)
        for (let k = 0; k < w; k++)
          if (g[r]?.[k] === '#')
            for (let a = 0; a < sub; a++)
              for (let b = 0; b < sub; b++)
                fb.fillRect(
                  Math.round(cx + k * cell + a * step),
                  Math.round(y + r * cell + b * step),
                  dot,
                  dot,
                  level,
                )
    cx += (w + 1) * cell
  }
}

// ── Bold titles and large numbers (the firmware font has no bold) ──────────

export const boldWidth = (text: string) => textWidth(text, font16x24)
export const BOLD_H = 24

export function boldText(
  fb: Framebuffer,
  text: string,
  x: number,
  y: number,
  level: number = INK.full,
): number {
  return drawText(fb, text, x, y, { font: font16x24, level })
}

/** A right arrow for "before → after", drawn to sit on the bold line's middle. */
export function arrow(fb: Framebuffer, x: number, y: number, w: number, level: number = INK.dim) {
  const mid = y + 12
  line(fb, x, mid, x + w, mid, level, { width: 2 })
  line(fb, x + w - 6, mid - 5, x + w, mid, level, { width: 2 })
  line(fb, x + w - 6, mid + 5, x + w, mid, level, { width: 2 })
}

// ── Pills, rings, bars ──────────────────────────────────────────────────────

export const pillWidth = (text: string) => textWidth(text, font8x12) + 16
export const PILL_H = 22

/** A pill: filled (dark text on light) for what needs you, outlined otherwise. */
export function pill(
  fb: Framebuffer,
  text: string,
  x: number,
  y: number,
  filled: boolean,
  level: number = INK.full,
) {
  const w = pillWidth(text)
  roundRect(fb, x, y, w, PILL_H, PILL_H / 2, filled ? { fill: level } : { stroke: level, width: 2 })
  drawText(fb, text, x + 8, y + 6, { font: font8x12, level: filled ? 0 : level })
  return w
}

/**
 * A gauge ring: the track faint, the arc from 12 o'clock clockwise for `frac`
 * of a turn, with tick marks inside like the G2 Component Gallery's progress ring.
 */
export function ring(fb: Framebuffer, cx: number, cy: number, r: number, thick: number, frac: number) {
  fillSector(fb, cx, cy, r - thick, r, 0, 360, INK.faint)
  const f = Math.max(0, Math.min(1, frac))
  if (f > 0) fillSector(fb, cx, cy, r - thick, r, 0, Math.max(4, f * 360), INK.full)
  for (let i = 0; i < 24; i++) {
    const a = ((i / 24) * 360 * Math.PI) / 180
    const r0 = r - thick - 7
    const r1 = r - thick - 3
    line(
      fb,
      cx + Math.sin(a) * r0,
      cy - Math.cos(a) * r0,
      cx + Math.sin(a) * r1,
      cy - Math.cos(a) * r1,
      INK.dim,
    )
  }
}

/** A segmented bar like Weather's ranges: `cells` cells, lit up to `frac`. */
export function segBar(
  fb: Framebuffer,
  x: number,
  y: number,
  w: number,
  frac: number,
  cells: number,
  level: number,
) {
  const gap = 2
  const cw = (w - gap * (cells - 1)) / cells
  const on = Math.round(cells * Math.max(0, Math.min(1, frac)))
  for (let i = 0; i < cells; i++) {
    const cx = Math.round(x + i * (cw + gap))
    if (i < on) fb.fillRect(cx, y, Math.max(1, Math.round(cw)), 6, level)
    else fb.fillRect(cx, y + 2, Math.max(1, Math.round(cw)), 2, INK.faint)
  }
}

/** A meter: a faint track and a solid fill, for a bet's price. */
export function meter(
  fb: Framebuffer,
  x: number,
  y: number,
  w: number,
  frac: number,
  level: number = INK.full,
) {
  fb.fillRect(x, y + 3, w, 2, INK.faint)
  fb.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, frac))), 8, level)
}

// ── Icons and marks ─────────────────────────────────────────────────────────

const ICON: Record<LensIcon, IconDraw> = {
  warning: icons.warning,
  up: icons.arrowUp,
  down: icons.arrowDown,
  bell: icons.bell,
  check: icons.check,
  clock: icons.clock,
  cross: icons.cross,
}

/** Hiking HUD's danger mark: the icon inside a circle. */
export function circleIcon(fb: Framebuffer, icon: LensIcon, cx: number, cy: number, r: number) {
  strokeCircle(fb, cx, cy, r, INK.full, 3)
  const s = Math.round(r * 0.95)
  ICON[icon](fb, Math.round(cx - s / 2), Math.round(cy - s / 2), s, INK.full)
}

const logoCache = new Map<string, Framebuffer>()

/** An app's mark (or Telegram's) as 4-bit light, from logos.ts. */
function logo(id: string, size: 24 | 32): Framebuffer | null {
  const key = `${id}:${size}`
  const hit = logoCache.get(key)
  if (hit) return hit
  const bits = LOGO_BITS[id]?.[size]
  if (!bits) return null
  const bytes = decodeBase64(bits)
  const fb = new Framebuffer(size, size)
  for (let i = 0; i < size * size; i++) {
    const byte = bytes[i >> 1] ?? 0
    const level = i % 2 === 0 ? byte >> 4 : byte & 15
    if (level) fb.set(i % size, Math.floor(i / size), level)
  }
  logoCache.set(key, fb)
  return fb
}

export function logoAt(fb: Framebuffer, id: string, x: number, y: number, size: 24 | 32) {
  const mark = logo(id, size)
  if (mark) fb.blit(mark, x, y)
}

/** Browsers, the Even WebView and Node (≥ 16) all have atob. */
function decodeBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
}
