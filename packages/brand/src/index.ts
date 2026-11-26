import { encode } from 'uqr'

/**
 * Sōba's brand pieces that more than one app draws: the website, the phone
 * page inside the Even app, and the social image. Plain SVG strings, so a
 * React page and a vanilla page render the same thing.
 */

export const BRAND = {
  name: 'Sōba',
  /** The action: pale mint, from the lit text in Abu's render (plan §R5.6). */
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
 * The mark: a tiny lit lens (2:1 like the G2 display) with three lines of
 * light. `x`, `y`, `w` place it inside a larger drawing (the QR's centre).
 */
export function markSvg(x = 0, y = 0, w = 32): string {
  const s = w / 32
  const r = (rx: number, ry: number, rw: number, rh: number, round: number, fill: string, opacity = 1) =>
    `<rect x="${x + rx * s}" y="${y + ry * s}" width="${rw * s}" height="${rh * s}" rx="${round * s}" fill="${fill}"${
      opacity < 1 ? ` fill-opacity="${opacity}"` : ''
    }/>`
  return [
    r(0, 0, 32, 16, 4, BRAND.lensGround),
    r(5, 4, 15, 1.8, 0.9, BRAND.lens),
    r(5, 7.2, 10, 1.8, 0.9, BRAND.lens, 0.7),
    r(5, 10.4, 6, 1.8, 0.9, BRAND.lens, 0.4),
  ].join('')
}

/** The mark alone as an SVG document, `w` wide (the share image's logo). */
export function markDocument(w = 32): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${w / 2}" width="${w}" height="${w / 2}">${markSvg(0, 0, w)}</svg>`
}

/**
 * The app icon: three lines of green light on black glass. `rounded` draws
 * the favicon's own corners and faint rim; home-screen icons stay square
 * because the phone rounds them itself. `title` names it for the browser tab;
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
  const line = (y: number, w: number, opacity: number) =>
    `<rect x="7" y="${y}" width="${w}" height="3" rx="1.5" fill="${BRAND.lens}"${
      opacity < 1 ? ` fill-opacity="${opacity}"` : ''
    }/>`
  const plate = rounded
    ? `<rect width="32" height="32" rx="8" fill="${BRAND.lensGround}"/><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="7.25" fill="none" stroke="${BRAND.lens}" stroke-opacity="0.25" stroke-width="1.5"/>`
    : `<rect width="32" height="32" fill="${BRAND.lensGround}"/>`
  const name = title ? `<title>${BRAND.name}</title>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${name}${plate}${line(10, 18, 1)}${line(15, 12, 0.7)}${line(20, 7, 0.4)}</svg>`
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
 * the lens mark in a clear centre. Error correction H keeps it readable with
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
  const mark =
    options.mark === false
      ? ''
      : markSvg(holeStart + quiet + 0.5, holeStart + quiet + (hole - markW / 2) / 2, markW)
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="geometricPrecision">`,
    `<rect width="${total}" height="${total}" rx="${quiet}" fill="${background}"/>`,
    `<g fill="${ink}">${parts.join('')}</g>`,
    finders.map(eye).join(''),
    mark,
    '</svg>',
  ].join('')
}
