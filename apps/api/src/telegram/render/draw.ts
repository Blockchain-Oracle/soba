import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { BRAND, markDocument } from '@soba/brand'
import type { Mode, VenueId } from '@soba/core'
import satori from 'satori'

/**
 * The bot's pictures (R6-10, `12-telegram-bot.md` §6.7): drawn with the same
 * engine as the website's share card (satori + resvg, `@vercel/og`), in the
 * same look: a near-black stage with green light from below, the Sōba mark,
 * the apps' real logos, Practice in violet. 1200×630, large type, so they
 * survive Telegram's compression; every picture also has a text caption.
 */

const SIZE = { width: 1200, height: 630 } as const
export const INK = '#eef4f1'
export const MUTED = '#a3b2ad'
export const FAINT = '#7f8f8a'
export const UP = '#52db9c'
export const DOWN = '#f8535a'
const PRACTICE = '#a78bfa'

/** A drawable element: what satori reads (a type, a style, children). No React needed. */
export interface El {
  type: string
  props: Record<string, unknown>
}
type Child = El | string | number | null | undefined | false
export type Style = Record<string, string | number>

/** A box. Every box is a flex box, as satori requires for more than one child. */
export function box(style: Style, ...children: Child[]): El {
  return {
    type: 'div',
    props: {
      style: { display: 'flex', ...style },
      children: children.filter((c) => c !== null && c !== undefined && c !== false),
    },
  }
}

export function img(src: string, size: number, style: Style = {}): El {
  return { type: 'img', props: { src, width: size, height: size, style } }
}

const MARK = `data:image/svg+xml,${encodeURIComponent(markDocument(64))}`

/** Each app's logo (a copy of the website's `public/logos`), drawn from disk: no fetch while drawing. */
const LOGO: Record<VenueId, string> = {
  hyperliquid: 'hyperliquid.png',
  gram: 'gram.png',
  polymarket: 'polymarket.png',
  trust: 'trust.svg',
  binance: 'binance.svg',
  bybit: 'bybit.jpg',
  okx: 'okx.png',
  coinbase: 'coinbase.svg',
}
const MIME: Record<string, string> = { png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg' }
const logos = new Map<VenueId, string>()

/** An app's logo as a `data:` URI (read once). */
export function appLogo(venue: VenueId): string {
  const known = logos.get(venue)
  if (known) return known
  const file = LOGO[venue]
  const uri = `data:${MIME[file.split('.').pop() ?? 'png']};base64,${readFileSync(fileURLToPath(new URL(`../../../assets/logos/${file}`, import.meta.url))).toString('base64')}`
  logos.set(venue, uri)
  return uri
}
export const coinLogo = (symbol: string) =>
  `https://app.hyperliquid.xyz/coins/${encodeURIComponent(symbol)}.svg`

/** A coin or app logo on a light disc, so dark marks read on the dark stage. */
export function disc(src: string, size: number): El {
  return box(
    {
      width: size,
      height: size,
      borderRadius: 999,
      background: '#eef2f1',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    img(src, Math.round(size * 0.78), { borderRadius: 999 }),
  )
}

/** The page every picture sits on: the stage, the mark top left, what it is and the world top right. */
export function stage(
  opts: { glow?: 'up' | 'down' | 'lens'; right?: Child[]; mode?: Mode },
  ...body: Child[]
): El {
  const glow =
    opts.glow === 'down'
      ? 'rgba(248,83,90,0.22)'
      : opts.glow === 'up'
        ? 'rgba(82,219,156,0.26)'
        : 'rgba(125,255,180,0.16)'
  return box(
    {
      width: '100%',
      height: '100%',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: 60,
      color: INK,
      fontFamily: 'sans-serif',
      background: `radial-gradient(80% 60% at 75% 110%, ${glow} 0%, rgba(0,0,0,0) 70%), linear-gradient(180deg, #030504 0%, #0d1514 45%, ${BRAND.fog} 100%)`,
    },
    box(
      { alignItems: 'center', justifyContent: 'space-between' },
      box({ alignItems: 'center', gap: 14, fontSize: 30 }, img(MARK, 56, { height: 28 }), 'Sōba'),
      box(
        { alignItems: 'center', gap: 12, fontSize: 24, color: MUTED },
        ...(opts.right ?? []),
        opts.mode === 'test'
          ? box(
              {
                padding: '6px 14px',
                borderRadius: 999,
                fontSize: 22,
                color: PRACTICE,
                background: 'rgba(167,139,250,0.14)',
              },
              'Practice',
            )
          : null,
      ),
    ),
    ...body,
  )
}

/** A small line chart from a day's values, as an SVG picture (null when there's too little to draw). */
export function spark(values: (number | null)[], width: number, height: number, up: boolean): El | null {
  const points = values.filter((v): v is number => v !== null && Number.isFinite(v))
  if (points.length < 2) return null
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const path = points
    .map(
      (v, i) =>
        `${((i / (points.length - 1)) * width).toFixed(1)},${(height - ((v - min) / span) * (height - 8) - 4).toFixed(1)}`,
    )
    .join(' ')
  const colour = up ? UP : DOWN
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><polyline points="${path}" fill="none" stroke="${colour}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>`
  return { type: 'img', props: { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, width, height } }
}

/** Geist Regular (OFL), the font `next/og` draws the website's share card with. */
const FONT_PATH = fileURLToPath(new URL('../../../assets/fonts/Geist-Regular.ttf', import.meta.url))

let ready: Promise<{ font: Buffer }> | null = null

/** The font and resvg's wasm, loaded once. */
function engine() {
  ready ??= (async () => {
    const wasm = await readFile(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm'))
    await initWasm(wasm)
    return { font: await readFile(FONT_PATH) }
  })()
  return ready
}

/** The picture as PNG bytes, ready for `InputFile`. */
export async function png(root: El): Promise<Buffer> {
  const { font } = await engine()
  // satori reads React-shaped elements: {type, props}.
  const svg = await satori(root as never, {
    ...SIZE,
    fonts: [{ name: 'sans-serif', data: font, weight: 400, style: 'normal' }],
  })
  return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: SIZE.width } }).render().asPng())
}

/** An SVG (a brand mark) as a square PNG, for the bot's profile photo. */
export async function svgPng(svg: string, width: number): Promise<Buffer> {
  await engine()
  return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng())
}
