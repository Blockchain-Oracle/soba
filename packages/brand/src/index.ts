import { encode } from 'uqr'

/**
 * Sōba's brand pieces that more than one app draws: the website, the phone
 * page inside the Even app, and the social image. Plain SVG strings, so a
 * React page and a vanilla page render the same thing.
 */

export const BRAND = {
  name: 'Sōba',
  /** The action: pale mint, from the lit text in the glasses render. */
  accent: '#e3f1e9',
  /** The page and the render's fog, for anything drawn on white (QR eyes). */
  page: '#1c2523',
  fog: '#2b3734',
  ink: '#17201e',
  /** The lens: green light on black glass, the same in both themes. */
  lens: '#7dffb4',
  lensGround: '#010604',
} as const

/**
 * The mark: 相, the first character of 相場 (the market price, and Sōba's
 * name). It is drawn from 木, a tree, and 目, an eye; the Shuowen dictionary
 * defines it as "to look closely". Strokes on a 64 grid, deep ink on a pale
 * mint tile. The tree's four strokes come first, then the eye's three.
 */
export const MARK = {
  /** The tile: pale mint, the lit text in the glasses render. */
  plate: '#e3f1e9',
  /** The strokes: the render's deep fog. */
  ink: '#1c2523',
  /** Stroke width on the 64 grid. */
  stroke: 4.4,
  /** Corner radius of a rounded tile on the 64 grid. */
  radius: 15,
  strokes: [
    'M9.5 22.5H28.5',
    'M19 11V53',
    'M18.5 24.5C16.5 31 13.5 36.5 9.5 41',
    'M19.5 26.5C22.5 29.5 25.5 32.5 28 35.5',
    'M38 13H52A2.5 2.5 0 0 1 54.5 15.5V48.5A2.5 2.5 0 0 1 52 51H38A2.5 2.5 0 0 1 35.5 48.5V15.5A2.5 2.5 0 0 1 38 13Z',
    'M35.5 26H54.5',
    'M35.5 38.5H54.5',
  ],
  /**
   * The mark redrawn for a 12 × 12 grid (`#` lit): the Even Hub store icon is
   * 24 px drawn in 2 × 2 blocks, where the strokes above would blur.
   */
  pixels: [
    '...#........',
    '...#...#####',
    '.#####.#...#',
    '...#...#...#',
    '..###..#####',
    '.#.#.#.#...#',
    '#..#...#...#',
    '...#...#####',
    '...#...#...#',
    '...#...#...#',
    '...#...#####',
    '...#........',
  ],
} as const

/** The 相 strokes alone, on the 64 grid, in `ink`. */
export function glyphSvg(ink: string = MARK.ink): string {
  return `<g fill="none" stroke="${ink}" stroke-width="${MARK.stroke}" stroke-linecap="round" stroke-linejoin="round">${MARK.strokes
    .map((d) => `<path d="${d}"/>`)
    .join('')}</g>`
}

/**
 * The mark as a tile `w` wide, placed at `x`, `y` inside a larger drawing
 * (the QR's centre).
 */
export function markSvg(x = 0, y = 0, w = 32): string {
  return `<g transform="translate(${x} ${y}) scale(${w / 64})"><rect width="64" height="64" rx="${MARK.radius}" fill="${MARK.plate}"/>${glyphSvg()}</g>`
}

/** The mark alone as an SVG document, `w` square (the share images' logo). */
export function markDocument(w = 32): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${w}" height="${w}">${markSvg(0, 0, 64)}</svg>`
}

/**
 * The app icon: 相 on the mint tile. `rounded` draws the favicon's own
 * corners; home-screen icons and the Telegram photo stay square because the
 * phone or Telegram rounds them itself. `title` names it for the browser tab;
 * images drawn from it leave it out (their encoder takes Latin-1 only, and
 * "ō" isn't).
 */
export function iconSvg({
  rounded = true,
  title = true,
}: {
  rounded?: boolean
  title?: boolean
} = {}): string {
  const plate = `<rect width="64" height="64"${rounded ? ` rx="${MARK.radius}"` : ''} fill="${MARK.plate}"/>`
  const name = title ? `<title>${BRAND.name}</title>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${name}${plate}${glyphSvg()}</svg>`
}

export interface QrOptions {
  /** Colour of the data dots. */
  ink?: string
  /** Colour of the three corner eyes. */
  eyes?: string
  /** The plate behind it: QR scanners need dark on light, so it stays light in dark mode. */
  background?: string
  /** Put the Sōba mark in the middle (the code carries extra error correction for it). */
  mark?: boolean
}

/**
 * A branded QR code as an SVG string: rounded dots, rounded violet eyes, and
 * the 相 mark in a clear centre. Error correction H keeps it readable with
 * the centre covered (the mark takes well under the 30% H can lose).
 */
export function qrSvg(text: string, options: QrOptions = {}): string {
  const ink = options.ink ?? BRAND.ink
  const eyes = options.eyes ?? BRAND.fog
  const background = options.background ?? '#ffffff'
  const qr = encode(text, { ecc: 'H', border: 0 })
  const n = qr.size
  const quiet = 2
  const total = n + quiet * 2
  // The clear centre: about a fifth of the side, odd so it sits on the grid.
  let hole = Math.max(5, Math.round(n * 0.22))
  if (hole % 2 === 0) hole += 1
  const holeStart = Math.floor((n - hole) / 2)
  const inHole = (x: number, y: number) =>
    options.mark !== false && x >= holeStart && x < holeStart + hole && y >= holeStart && y < holeStart + hole
  // The finder patterns are drawn whole, so their modules are skipped below.
  const finders = [
    [0, 0],
    [n - 7, 0],
    [0, n - 7],
  ] as const
  const inFinder = (x: number, y: number) =>
    finders.some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7)

  const parts: string[] = []
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.data[y]?.[x] || inFinder(x, y) || inHole(x, y)) continue
      parts.push(`<circle cx="${x + quiet + 0.5}" cy="${y + quiet + 0.5}" r="0.42"/>`)
    }
  }
  const eye = ([fx, fy]: readonly [number, number]) => {
    const ox = fx + quiet
    const oy = fy + quiet
    return [
      `<rect x="${ox + 0.5}" y="${oy + 0.5}" width="6" height="6" rx="1.8" fill="none" stroke="${eyes}" stroke-width="1"/>`,
      `<rect x="${ox + 2}" y="${oy + 2}" width="3" height="3" rx="0.9" fill="${eyes}"/>`,
    ].join('')
  }
  const markW = hole - 1
  const mark = options.mark === false ? '' : markSvg(holeStart + quiet + 0.5, holeStart + quiet + 0.5, markW)
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="geometricPrecision">`,
    `<rect width="${total}" height="${total}" rx="${quiet}" fill="${background}"/>`,
    `<g fill="${ink}">${parts.join('')}</g>`,
    finders.map(eye).join(''),
    mark,
    '</svg>',
  ].join('')
}
