import { ADVANCE, KERN } from './metrics'

/**
 * How wide text is on the G2, in pixels. The glasses pass Even's own pretext;
 * the website passes `lensMeasure`, the same numbers for the characters Sōba
 * writes (see scripts/lens-metrics.ts), so a frame lays out to the same pixel
 * on both.
 */
export interface Measure {
  width(text: string): number
  /** The text cut to fit `maxPx`, ending in "..." when it was cut (pretext's pxTruncate). */
  truncate(text: string, maxPx: number): string
}

/** The firmware draws a 4 px placeholder for a glyph it lacks. */
const MISSING_PX = 4

let pairs: Map<number, number> | null = null
function kernOf(a: number, b: number): number {
  if (!pairs) {
    pairs = new Map()
    for (const [left, row] of Object.entries(KERN)) {
      const l = left.codePointAt(0) ?? 0
      const chars = Array.from(row)
      for (let i = 0; i + 1 < chars.length; i += 2) {
        pairs.set(l * 0x110000 + (chars[i]!.codePointAt(0) ?? 0), Number(chars[i + 1]) - 5)
      }
    }
  }
  return pairs.get(a * 0x110000 + b) ?? 0
}

function width(text: string): number {
  const cps = Array.from(text, (c) => c.codePointAt(0) ?? 0)
  let w = 0
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i]!
    const next = cps[i + 1]
    w += (ADVANCE[cp] ?? (cp >= 32 ? MISSING_PX : 0)) + (next ? kernOf(cp, next) : 0)
  }
  return w
}

function truncate(text: string, maxPx: number): string {
  if (width(text) <= maxPx) return text
  const ellipsis = '...'
  const chars = Array.from(text)
  let lo = 0
  let hi = chars.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (width(chars.slice(0, mid).join('') + ellipsis) <= maxPx) lo = mid
    else hi = mid - 1
  }
  return lo > 0 ? chars.slice(0, lo).join('') + ellipsis : ''
}

/** The G2 font's measure for Sōba's characters, without pretext's CJK tables. */
export const lensMeasure: Measure = { width, truncate }
