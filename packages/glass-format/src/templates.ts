import { BRIGHTNESS, DISPLAY, type GlassView, type LensLayout, type LensRow, type Tone } from '@soba/core'
import { drawText, Framebuffer, font8x12, font16x24, line, polyline, textWidth } from 'g2-kit/core'
import {
  arrow,
  BOLD_H,
  boldText,
  boldWidth,
  circleIcon,
  dotCell,
  dotText,
  dotWidth,
  INK,
  logoAt,
  meter,
  PILL_H,
  pill,
  pillWidth,
  ring,
  segBar,
} from './art'
import {
  alignCenter,
  alignRight,
  type Border,
  brightnessOf,
  CAPTURE_ID,
  classicFrame,
  type FrameImage,
  type FrameText,
  fitText,
  geometryOf,
  HEADER_ID,
  IMAGE_ID,
  inner,
  type LensFrame,
  LINE_BOX,
  PAD,
  textOnlyView,
  withTrail,
} from './frame'
import { lensSafe } from './index'
import type { Measure } from './measure'
import { drawPicture } from './pictures'

/**
 * Lens 3.0's templates (plan R7; context/product-fidelity/48-lens-3.md): one
 * frame plan per kind of screen, each within the SDK's page (≤ 8 text boxes,
 * ids 1–8, the hint id 7 taking input; ≤ 4 images, ids 10–13, each ≤ 288×144).
 *
 * Rules every template keeps (Codex review, 27 Nov):
 * - Images are opaque on the G2, so they never sit under text or an outline.
 * - Nothing that ticks lives in the header (id 1) or the hint (id 7): those
 *   name the screen, and changing them is a new page.
 * - The selection is an outline on its own row box, so moving it is one page
 *   rebuild on a swipe while values keep ticking as cheap text upgrades.
 */

const W = DISPLAY.width
const H = DISPLAY.height
const TOP = LINE_BOX + 4
const HINT_Y = H - LINE_BOX
const SELECTED: Border = { width: 2, color: 13, radius: 8 }
const BOX: Border = { width: 2, color: 9, radius: 10 }
const lines = (n: number) => n * DISPLAY.lineHeightPx + PAD * 2 + 4

class Plan {
  readonly texts: FrameText[] = []
  readonly images: FrameImage[] = []
  /** Set when a template can't show its words whole: the classic frame is used instead. */
  unfit = false
  constructor(readonly m: Measure) {}

  text(id: number, box: Omit<FrameText, 'id' | 'name'>) {
    this.texts.push({ id, name: `t${id}`, ...box })
  }

  image(x: number, y: number, width: number, height: number, key: string, paint: (fb: Framebuffer) => void) {
    const id = IMAGE_ID + this.images.length
    let fb: Framebuffer | null = null
    this.images.push({
      id,
      name: `img${id - IMAGE_ID}`,
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(width),
      height: Math.round(height),
      key,
      draw: () => {
        if (!fb) {
          fb = new Framebuffer(Math.round(width), Math.round(height))
          paint(fb)
        }
        return fb
      },
    })
  }

  /** The screen's name (left) and its status (right), and its hint: the same three boxes on every screen. */
  frame(view: GlassView, opts: { headerLeftX?: number; headerRightW?: number } = {}) {
    const x = opts.headerLeftX ?? 0
    const rw = opts.headerRightW ?? 150
    this.text(HEADER_ID, {
      x,
      y: 0,
      width: W - rw - 8 - x,
      height: LINE_BOX,
      content: fitText(this.m, view.headerLeft, W - rw - 8 - x),
      brightness: BRIGHTNESS.dim,
    })
    if (view.headerRight)
      this.text(2, {
        x: W - rw,
        y: 0,
        width: rw,
        height: LINE_BOX,
        content: alignRight(this.m, view.headerRight, rw),
        brightness: view.freshness === 'live' ? BRIGHTNESS.dim : BRIGHTNESS.bright,
      })
    this.text(CAPTURE_ID, {
      x: 0,
      y: HINT_Y,
      width: W,
      height: LINE_BOX,
      content: lensSafe(view.hint),
      brightness: BRIGHTNESS.dim,
    })
  }

  done(): LensFrame {
    this.texts.sort((a, b) => a.id - b.id)
    return {
      texts: this.texts,
      images: this.images,
      geometry: geometryOf(this.texts, this.images),
      imagesKey: this.images.map((i) => i.key).join('|'),
    }
  }
}

const rowTone = (row: LensRow, on: boolean): number =>
  on ? BRIGHTNESS.bright : brightnessOf(row.tone as Tone)
const pointer = (on: boolean) => (on ? '▶ ' : '')
const rowValue = (row: LensRow) => [row.value, row.tag].filter(Boolean).join(' · ')

// ── Home: the day's P/L in dot digits beside the apps (d1) ──────────────────

/** Whether a row's words and value fit a box this wide, whole. */
const fitsWhole = (m: Measure, row: LensRow, width: number) =>
  m.width(lensSafe(row.text)) + m.width(lensSafe(rowValue(row))) + 2 * (m.width(' ') || 6) <= inner(width)

function home(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'home' }>) {
  p.frame(view)
  const rowX = 38
  // Beside the big number the rows are narrow. A page with a row that can't fit there whole
  // gives its rows the full width instead (the number waits for the next page), and a row
  // too long even for that sends the screen back to words: a cut row is never drawn.
  const wide = l.rows.some((row) => !fitsWhole(p.m, row, 308 - rowX))
  const rowW = wide ? W - rowX - 4 : 308 - rowX
  if (wide && l.rows.some((row) => !fitsWhole(p.m, row, rowW))) p.unfit = true
  l.rows.forEach((row, i) => {
    const on = i === l.selected
    p.text(3 + i, {
      x: rowX,
      y: TOP + i * LINE_BOX,
      width: rowW,
      height: LINE_BOX,
      content: withTrail(p.m, row.text, row.value ?? '', rowW),
      brightness: rowTone(row, on),
      ...(on ? { border: SELECTED } : {}),
    })
  })
  // App marks beside the rows, outside their outlines: two tiles of two rows.
  for (const half of [0, 1]) {
    const rows = l.rows.slice(half * 2, half * 2 + 2)
    if (!rows.some((r) => r.venue)) continue
    p.image(
      8,
      TOP + half * 2 * LINE_BOX + 7,
      24,
      LINE_BOX + 24,
      `logos:${rows.map((r) => r.venue ?? '').join(',')}`,
      (fb) => {
        rows.forEach((r, k) => {
          if (r.venue) logoAt(fb, r.venue, 0, k * LINE_BOX, 24)
        })
      },
    )
  }
  if (wide) return
  const cell = dotCell(l.big, 250, 8)
  p.image(318, 52, 252, 60, `big:${l.big}:${cell}`, (fb) =>
    dotText(fb, l.big, Math.round((252 - dotWidth(l.big, cell)) / 2), Math.round((60 - cell * 7) / 2), cell),
  )
  p.text(8, {
    x: 314,
    y: 118,
    width: W - 314,
    height: lines(2),
    content: [l.caption, l.sub ?? ''].map((s) => alignCenter(p.m, s, W - 314)).join('\n'),
    brightness: BRIGHTNESS.normal,
  })
}

// ── Lists with a bar per row: Needs you, an app's positions (d5) ────────────

const BAR_X = 214
const BAR_W = 200

function bars(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'bars' }>) {
  p.frame(view)
  l.rows.forEach((row, i) => {
    const on = i === l.selected
    const y = TOP + i * LINE_BOX
    // The words stop before the bar; the value and its flag sit after it. A row without a bar
    // (an app's reason, "Approval was removed") has the whole width, so it's never cut short.
    const name =
      row.fill === undefined
        ? lensSafe(pointer(on) + row.text)
        : p.m.truncate(lensSafe(pointer(on) + row.text), BAR_X - PAD * 3)
    p.text(3 + i, {
      x: 0,
      y,
      width: W,
      height: LINE_BOX,
      content: withTrail(p.m, name, rowValue(row), W),
      brightness: rowTone(row, on),
      ...(on ? { border: SELECTED } : {}),
    })
    if (row.fill !== undefined) {
      // A thin tile at the row's middle, clear of the outline's top and bottom lines.
      p.image(BAR_X, y + 10, BAR_W, 20, `bar:${Math.round(row.fill * 16)}:${row.tone}`, (fb) =>
        segBar(fb, 0, 7, BAR_W, row.fill ?? 0, 16, row.tone === 'bright' ? INK.full : INK.normal),
      )
    }
  })
}

// ── Bets: a YES meter per row (d13) ──────────────────────────────────────────

function odds(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'odds' }>) {
  // The bets' own page count, unless the header has a warning to show (OFFLINE, stale).
  p.frame(l.page && view.freshness === 'live' ? { ...view, headerRight: l.page } : view)
  const rowH = lines(2)
  l.rows.forEach((row, i) => {
    const on = i === l.selected
    const y = TOP + i * (rowH + 3)
    const second = withTrail(p.m, '', rowValue(row), W)
    p.text(3 + i, {
      x: 0,
      y,
      width: W,
      height: rowH,
      content: `${fitText(p.m, pointer(on) + row.text, W)}\n${second}`,
      brightness: rowTone(row, on),
      ...(on ? { border: SELECTED } : {}),
    })
    p.image(14, y + 38, 280, 20, `odds:${Math.round((row.fill ?? 0) * 100)}:${on}`, (fb) =>
      meter(fb, 0, 6, 280, row.fill ?? 0, on ? INK.full : INK.normal),
    )
  })
}

// ── Apps strip: every app's mark and state (d3) ─────────────────────────────

const STRIP_STEP = 69

/** Where the strip draws app `k`'s mark on the 576 × 288 lens (the hero flies each logo to it). */
export function stripSlot(k: number): { x: number; y: number; size: number } {
  return { x: 10 + k * STRIP_STEP + 15, y: TOP + 2, size: 32 }
}

function strip(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'strip' }>) {
  p.frame(view)
  for (const half of [0, 1]) {
    const apps = l.apps.slice(half * 4, half * 4 + 4)
    if (!apps.length) continue
    p.image(
      10 + half * 4 * STRIP_STEP,
      TOP + 2,
      4 * STRIP_STEP - 4,
      62,
      `strip:${apps.map((a) => `${a.venue}.${a.state}`).join(',')}`,
      (fb) =>
        apps.forEach((a, k) => {
          const x = k * STRIP_STEP
          logoAt(fb, a.venue, x + 15, 0, 32)
          const label = a.state === 'wait' ? '...' : a.state
          const pw = pillWidth(label)
          pill(
            fb,
            label,
            Math.max(0, x + 31 - Math.round(pw / 2)),
            38,
            a.state === 'act',
            a.state === 'act' || a.state === 'watch' ? INK.full : INK.dim,
          )
        }),
    )
  }
  // The caret under the chosen mark: text, so a swipe moves it with one cheap upgrade.
  const space = p.m.width(' ') || 5
  const caretX = 10 + l.selected * STRIP_STEP + 31 - PAD - Math.round(p.m.width('▲') / 2)
  p.text(3, {
    x: 0,
    y: TOP + 66,
    width: W,
    height: LINE_BOX,
    content: l.selected >= 0 ? `${' '.repeat(Math.max(0, Math.round(caretX / space)))}▲` : ' ',
    brightness: BRIGHTNESS.bright,
  })
  l.lines.forEach(
    (s, i) =>
      void p.text(4 + i, {
        x: 0,
        y: TOP + 66 + LINE_BOX + i * LINE_BOX,
        width: W,
        height: LINE_BOX,
        content: fitText(p.m, s, W),
        brightness: i === 0 ? BRIGHTNESS.bright : BRIGHTNESS.normal,
      }),
  )
}

// ── Frames: the danger card (d6), the countdown (d8), a Telegram call (d21) ─

function frameScreen(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'frame' }>) {
  const call = l.style === 'call'
  p.frame(view, call ? { headerLeftX: 36 } : {})
  const choiceY = HINT_Y - 2 * LINE_BOX
  l.choices.forEach((c, i) => {
    const on = i === l.selected
    p.text(5 + i, {
      x: 0,
      y: choiceY + i * LINE_BOX,
      width: W,
      height: LINE_BOX,
      content: fitText(p.m, `${on ? '▶' : '▷'} ${c}`, W),
      brightness: on ? BRIGHTNESS.bright : BRIGHTNESS.normal,
      ...(on ? { border: SELECTED } : {}),
    })
  })
  if (l.style === 'countdown') {
    l.lines.forEach(
      (s, i) =>
        void p.text(3 + i, {
          x: 0,
          y: TOP + i * LINE_BOX,
          width: W,
          height: LINE_BOX,
          content: fitText(p.m, s, W),
          brightness: i === 0 ? BRIGHTNESS.bright : BRIGHTNESS.normal,
        }),
    )
    // The time left as a draining bar of glyphs: text, so it ticks without a picture.
    const cell = p.m.width('━') || 20
    const cells = Math.floor(inner(W) / cell)
    const on = l.total ? Math.round((cells * Math.max(0, l.left ?? 0)) / l.total) : cells
    p.text(8, {
      x: 0,
      y: TOP + 2 * LINE_BOX,
      width: W,
      height: LINE_BOX,
      content: '━'.repeat(on) + '─'.repeat(Math.max(0, cells - on)),
      brightness: BRIGHTNESS.bright,
    })
    return
  }
  if (call) {
    p.image(8, 8, 24, 24, 'logo:telegram', (fb) => logoAt(fb, 'telegram', 0, 0, 24))
  }
  const left = call ? 10 : 140
  if (!call && l.icon) {
    p.image(10, TOP + 2, 120, 120, `icon:${l.icon}`, (fb) => circleIcon(fb, l.icon ?? 'warning', 60, 60, 54))
  }
  let y = TOP + 2
  if (l.pills.length) {
    p.image(left, y, 288, PILL_H, `pills:${l.pills.join(',')}`, (fb) => {
      let x = 0
      l.pills.forEach((s, i) => {
        x += pill(fb, s, x, 0, i === 0) + 8
      })
    })
    y += PILL_H + 4
  }
  const title = l.title.toUpperCase()
  p.image(left, y, Math.min(288, boldWidth(title) + 2), BOLD_H + 2, `title:${title}`, (fb) =>
    boldText(fb, title, 0, 1),
  )
  y += BOLD_H + 4
  l.lines.forEach(
    (s, i) =>
      void p.text(3 + i, {
        x: left - PAD,
        y: y + i * (LINE_BOX - 6),
        width: W - left + PAD,
        height: LINE_BOX,
        content: fitText(p.m, s, W - left + PAD),
        brightness: i === 0 ? BRIGHTNESS.normal : BRIGHTNESS.bright,
      }),
  )
}

// ── Ring: one position near liquidation (d7) ────────────────────────────────

function ringScreen(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'ring' }>) {
  p.frame(view)
  const value = `${l.pct.toFixed(l.pct < 10 ? 1 : 0)}%`
  p.image(14, TOP, 140, 140, `ring:${value}:${l.scale}`, (fb) => {
    ring(fb, 70, 70, 68, 10, l.pct / l.scale)
    const cell = dotCell(value, 92, 5)
    dotText(fb, value, Math.round(70 - dotWidth(value, cell) / 2), Math.round(70 - (cell * 7) / 2), cell)
  })
  p.text(8, {
    x: 0,
    y: TOP + 142,
    width: 168,
    height: LINE_BOX,
    content: alignCenter(p.m, l.caption, 168),
    brightness: BRIGHTNESS.dim,
  })
  l.facts.forEach(
    ([k, v], i) =>
      void p.text(3 + i, {
        x: 176,
        y: TOP + i * LINE_BOX,
        width: W - 176,
        height: LINE_BOX,
        content: withTrail(p.m, k, v, W - 176),
        brightness: i === 0 ? BRIGHTNESS.bright : BRIGHTNESS.normal,
      }),
  )
}

// ── Detail: the chart over four numbers (d11) ───────────────────────────────

function detail(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'detail' }>) {
  p.frame(view)
  if (view.picture) {
    const chart = view.picture
    let tiles: ReturnType<typeof drawPicture> | null = null
    for (const i of [0, 1]) {
      p.image(i * 288, TOP, 288, 128, `chart:${JSON.stringify(chart)}#${i}`, (fb) => {
        tiles ??= drawPicture(chart)
        const tile = tiles[i]
        if (tile) fb.blit(tile.fb, 0, 0)
      })
    }
  }
  const tableY = TOP + 130
  l.facts.forEach(([k, v], i) => {
    const col = i % 2
    p.text(3 + i, {
      x: col * 288,
      y: tableY + Math.floor(i / 2) * (LINE_BOX - 2),
      width: 288,
      height: LINE_BOX,
      content: withTrail(p.m, k, v, 288),
      brightness: BRIGHTNESS.normal,
    })
  })
}

// ── The read-back: sizes, before → after, the price faint and lower (d9, d10) ─

function review(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'review' }>) {
  p.frame(view)
  // Every exact term shows; the change, the sizes and the price only take room that's left.
  // With the size chosen in the chips and the change drawn, the first term ("Close 50% of ETH
  // short") says what the header and the chips already say: it stays in the text twin (the
  // website, voice, text-only glasses), not on this page, so nothing reads twice.
  const all = view.body.filter((line) => line.text)
  // One firmware line (27 px) plus padding; the boxes stay full height and overlap by a hair.
  const step = LINE_BOX - 5
  const room = HINT_Y - TOP
  const changeH = l.change ? 32 : 0
  const priceH = l.price ? step : 0
  const fitsSizes = (n: number) => Boolean(l.sizes) && changeH + n * step + priceH + step <= room
  const drop = l.change && l.sizes && fitsSizes(all.length - 1) ? 1 : 0
  const terms = all.slice(drop)
  const withSizes = fitsSizes(terms.length)
  const withPrice = Boolean(l.price) && changeH + terms.length * step + priceH <= room
  let y = TOP
  if (l.sizes && withSizes) {
    const slot = Math.floor(inner(W) / Math.max(1, l.sizes.options.length))
    const space = p.m.width(' ') || 5
    let content = ''
    l.sizes.options.forEach((o, i) => {
      const label = i === l.sizes?.selected ? `▶ ${o}` : o
      const target = i * slot
      const pad = Math.max(1, Math.round((target - p.m.width(content)) / space))
      content += (i ? ' '.repeat(pad) : '') + label
    })
    p.text(8, {
      x: 0,
      y,
      width: W,
      height: LINE_BOX,
      content: lensSafe(content),
      brightness: BRIGHTNESS.bright,
    })
    y += step
  }
  if (l.change) {
    const { label, before, after } = l.change
    // Two tiles, since one image holds at most 288 px: "Size 6,984 →" then "3,492 ETH".
    // The label is in the picture, so the terms keep all four text boxes.
    const labelW = textWidth(label, font8x12) + 10
    const leftW = Math.min(288, labelW + boldWidth(before) + 8 + 26)
    p.image(8, y + 2, leftW, 28, `ba0:${label}:${before}`, (fb) => {
      drawText(fb, label, 0, 9, { font: font8x12, level: INK.dim })
      // Before reads quieter than after, but never faint: it has to hold up over daylight.
      boldText(fb, before, labelW, 2, INK.normal)
      arrow(fb, labelW + boldWidth(before) + 6, 2, 18)
    })
    p.image(8 + leftW, y + 2, Math.min(288, boldWidth(after) + 2), 28, `ba1:${after}`, (fb) =>
      boldText(fb, after, 0, 2, INK.full),
    )
    y += changeH
  }
  terms.slice(0, 4).forEach(
    (line, i) =>
      void p.text(3 + i, {
        x: 0,
        y: y + i * step,
        width: W,
        height: LINE_BOX,
        content: lensSafe(line.text),
        brightness: brightnessOf(line.tone),
      }),
  )
  y += Math.min(4, terms.length) * step
  // The faint price takes the first free box after the terms (ids 3–6), so the page stays at eight.
  if (l.price && withPrice && terms.length < 4)
    p.text(3 + terms.length, {
      x: 0,
      y,
      width: W,
      height: LINE_BOX,
      content: fitText(p.m, l.price, W),
      brightness: BRIGHTNESS.dim,
    })
}

// ── Ladder: where a stop or target sits (d12) ───────────────────────────────

function ladder(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'ladder' }>) {
  p.frame(view)
  const prices = [...l.levels.map((v) => v.price), l.mark]
  const lo = Math.min(...prices)
  const hi = Math.max(...prices)
  const span = hi - lo || 1
  // Labels sit 13 px above their rung: the top rung keeps room for its own.
  const top = TOP + 18
  const height = HINT_Y - 8 - top
  const at = (price: number) => Math.round(top + ((hi - price) / span) * height)
  const key = `ladder:${l.levels.map((v) => `${v.label}${v.price}`).join(',')}:${l.mark.toPrecision(5)}`
  const paint = (fb: Framebuffer, y0: number) => {
    line(fb, 30, top - y0, 30, top + height - y0, INK.dim, { width: 2 })
    for (const v of l.levels) {
      const y = at(v.price) - y0
      line(
        fb,
        22,
        y,
        150,
        y,
        v.tone === 'bright' ? INK.full : INK.normal,
        v.tone === 'bright' ? { width: 2 } : { dash: 'dashed' },
      )
      drawText(fb, v.label, 40, y - 13, {
        font: font8x12,
        level: v.tone === 'bright' ? INK.full : INK.normal,
      })
    }
    const my = at(l.mark) - y0
    polyline(
      fb,
      [
        { x: 4, y: my - 6 },
        { x: 16, y: my },
        { x: 4, y: my + 6 },
      ],
      INK.full,
      { width: 2 },
    )
    line(fb, 18, my, 150, my, INK.full)
  }
  const y0 = top - 16
  const total = height + 22
  const half = Math.ceil(total / 2)
  p.image(8, y0, 156, half, `${key}#0`, (fb) => paint(fb, y0))
  p.image(8, y0 + half, 156, total - half, `${key}#1`, (fb) => paint(fb, y0 + half))
  if (l.facts?.length) {
    l.facts.forEach(
      ([k, v], i) =>
        void p.text(3 + i, {
          x: 176,
          y: TOP + i * LINE_BOX,
          width: W - 176,
          height: LINE_BOX,
          content: withTrail(p.m, k, v, W - 176),
          brightness: i === 0 ? BRIGHTNESS.bright : BRIGHTNESS.normal,
        }),
    )
    return
  }
  // A review: its terms beside the ladder, every one whole, or this page isn't used.
  view.body
    .filter((line) => line.text)
    .slice(0, 4)
    .forEach((line, i) => {
      const text = lensSafe(line.text)
      if (p.m.width(text) > inner(W - 176)) p.unfit = true
      p.text(3 + i, {
        x: 176,
        y: TOP + i * LINE_BOX,
        width: W - 176,
        height: LINE_BOX,
        content: text,
        brightness: brightnessOf(line.tone),
      })
    })
}

// ── Wallet swap (d15w) ──────────────────────────────────────────────────────

function swap(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'swap' }>) {
  p.frame(view, l.venue ? { headerLeftX: 36 } : {})
  if (l.venue) {
    const venue = l.venue
    p.image(8, 8, 24, 24, `logo:${venue}`, (fb) => logoAt(fb, venue, 0, 0, 24))
  }
  l.big.forEach(
    (s, i) =>
      void p.image(10, TOP + 4 + i * 34, Math.min(288, boldWidth(s) + 2), BOLD_H + 2, `big:${s}:${i}`, (fb) =>
        boldText(fb, s, 0, 1, i === 0 ? INK.full : INK.bright),
      ),
  )
  l.lines.forEach(
    (s, i) =>
      void p.text(3 + i, {
        x: 0,
        y: TOP + 76 + i * LINE_BOX,
        width: W,
        height: LINE_BOX,
        content: fitText(p.m, s, W),
        brightness: i === 0 ? BRIGHTNESS.normal : BRIGHTNESS.dim,
      }),
  )
}

// ── Voice: the words as they're heard (d14) ─────────────────────────────────

function voice(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'voice' }>) {
  // The mic sits left of the status ("listening", "heard"), never under it.
  const status = p.m.width(lensSafe(view.headerRight)) + PAD * 2
  p.frame(view)
  p.image(W - status - 36, 7, 24, 24, `mic:${l.listening}`, (fb) => micGlyph(fb, l.listening))
  const said = l.said ? `"${l.said}${l.listening ? '' : '"'}` : ''
  p.text(3, {
    x: 0,
    y: TOP,
    width: W,
    height: lines(3),
    content: wrap(p.m, said, W, 3).join('\n'),
    brightness: BRIGHTNESS.bright,
  })
  l.lines.forEach(
    (s, i) =>
      void p.text(4 + i, {
        x: 0,
        y: TOP + lines(3) + 2 + i * LINE_BOX,
        width: W,
        height: LINE_BOX,
        content: fitText(p.m, s, W),
        brightness: i === 0 ? BRIGHTNESS.bright : BRIGHTNESS.normal,
      }),
  )
}

function micGlyph(fb: Framebuffer, on: boolean) {
  const level = on ? INK.full : INK.dim
  fb.fillRect(9, 2, 6, 12, level)
  line(fb, 5, 11, 5, 14, level, { width: 2 })
  line(fb, 19, 11, 19, 14, level, { width: 2 })
  line(fb, 5, 15, 19, 15, level, { width: 2 })
  line(fb, 12, 16, 12, 21, level, { width: 2 })
}

/** Word wrap to `max` lines with the firmware's widths. */
function wrap(m: Measure, text: string, width: number, max: number): string[] {
  const room = inner(width)
  const out: string[] = []
  let cur = ''
  for (const word of lensSafe(text).split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word
    if (cur && m.width(next) > room) {
      out.push(cur)
      cur = word
    } else cur = next
  }
  if (cur) out.push(cur)
  if (out.length > max) return [...out.slice(0, max - 1), m.truncate(out.slice(max - 1).join(' '), room)]
  return out
}

// ── While away: the clock and what happened (d15, d20) ──────────────────────

function away(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'away' }>) {
  p.frame(view)
  // The clock column is narrow enough to leave the list its words.
  const colW = 224
  const cell = dotCell(l.clock, colW - 12, 8)
  p.image(6, TOP + 4, colW - 8, 60, `clock:${l.clock}:${cell}`, (fb) =>
    dotText(
      fb,
      l.clock,
      Math.round((colW - 8 - dotWidth(l.clock, cell)) / 2),
      Math.round((60 - cell * 7) / 2),
      cell,
    ),
  )
  p.text(3, {
    x: 0,
    y: TOP + 66,
    width: colW,
    height: LINE_BOX,
    content: alignCenter(p.m, l.date, colW),
    brightness: BRIGHTNESS.dim,
  })
  p.text(4, {
    x: 0,
    y: TOP + 66 + LINE_BOX - 4,
    width: colW,
    height: lines(2),
    content: l.notes.map((s) => fitText(p.m, s, colW)).join('\n'),
    brightness: BRIGHTNESS.normal,
  })
  const listX = colW + 4
  const listW = W - listX
  p.text(5, {
    x: listX,
    y: TOP,
    width: listW,
    height: lines(5),
    content: [
      l.title ?? 'While you were away',
      ...l.items.map((it, i) =>
        fitText(p.m, [i === l.selected ? '▶' : '·', it.time, it.text].filter(Boolean).join(' '), listW),
      ),
    ].join('\n'),
    brightness: BRIGHTNESS.normal,
    border: BOX,
  })
  if (l.session)
    p.text(8, {
      x: listX,
      y: TOP + lines(5) + 2,
      width: listW,
      height: LINE_BOX,
      content: fitText(p.m, l.session, listW),
      brightness: BRIGHTNESS.dim,
    })
}

// ── Today: P/L across the session (d4) ──────────────────────────────────────

function arc(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'arc' }>) {
  p.frame(view)
  const top = TOP
  const height = 144
  const pts = l.points
  const lo = Math.min(0, ...pts)
  const hi = Math.max(0, ...pts)
  const span = hi - lo || 1
  const X = (i: number) => 16 + ((W - 48) * i) / Math.max(1, pts.length - 1)
  const Y = (v: number) => Math.round(12 + ((hi - v) / span) * (height - 30))
  const key = `arc:${pts.map((v) => v.toPrecision(3)).join(',')}:${l.marks.map((mk) => mk.label).join(',')}`
  for (const i of [0, 1]) {
    p.image(i * 288, top, 288, height, `${key}#${i}`, (fb) => {
      const ox = i * 288
      const zero = Y(0)
      for (let x = 0; x < 288; x += 8) fb.fillRect(x, zero, 4, 1, INK.faint)
      if (pts.length > 1)
        polyline(
          fb,
          pts.map((v, k) => ({ x: Math.round(X(k) - ox), y: Y(v) })),
          INK.full,
          { width: 2 },
        )
      for (const mk of l.marks) {
        const k = Math.round(mk.at * (pts.length - 1))
        const x = Math.round(X(k) - ox)
        const y = Y(pts[k] ?? 0)
        if (x < -40 || x > 330) continue
        fb.fillRect(x - 4, y - 4, 9, 9, INK.full)
        fb.fillRect(x - 2, y - 2, 5, 5, 0)
        drawText(fb, mk.label, x - Math.round(textWidth(mk.label, font8x12) / 2), y - 22, {
          font: font8x12,
          level: INK.normal,
        })
      }
    })
  }
  const space = p.m.width(' ') || 5
  let ticks = ''
  l.ticks.forEach((t, i) => {
    const target =
      i === 0 ? 0 : i === l.ticks.length - 1 ? inner(W) - p.m.width(t) : inner(W) / 2 - p.m.width(t) / 2
    ticks += ' '.repeat(Math.max(i ? 1 : 0, Math.round((target - p.m.width(ticks)) / space))) + t
  })
  p.text(3, {
    x: 0,
    y: top + height + 2,
    width: W,
    height: LINE_BOX,
    content: lensSafe(ticks),
    brightness: BRIGHTNESS.dim,
  })
}

// ── Shortcuts checklist (d22) ───────────────────────────────────────────────

function checklist(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'checklist' }>) {
  // Its own page count, unless the header has a warning to show (OFFLINE, stale).
  p.frame(l.page && view.freshness === 'live' ? { ...view, headerRight: l.page } : view)
  // The rule in front is always whole (up to three lines under its name); if both rows can't
  // fit whole, the other one gives way, a line at a time.
  const indent = '    '
  const room = W - p.m.width(indent)
  const most = l.rows.map(() => 3)
  const ruleOf = (i: number) => wrap(p.m, l.rows[i]?.rule ?? '', room, most[i] ?? 1)
  const total = () => l.rows.reduce((sum, _, i) => sum + lines(1 + ruleOf(i).length) + 2, 0) - 2
  for (let i = 0; i < l.rows.length; i++) {
    while (i !== l.selected && TOP + total() > HINT_Y && (most[i] ?? 1) > 1) most[i] = (most[i] ?? 1) - 1
  }
  let y = TOP
  l.rows.forEach((r, i) => {
    const on = i === l.selected
    const rule = ruleOf(i).map((line) => indent + line)
    const height = lines(1 + rule.length)
    p.text(3 + i, {
      x: 0,
      y,
      width: W,
      height,
      content: [withTrail(p.m, `${r.on ? '■' : '□'} ${r.name}`, r.state, W), ...rule].join('\n'),
      brightness: on ? BRIGHTNESS.bright : r.on ? BRIGHTNESS.normal : BRIGHTNESS.dim,
      ...(on ? { border: SELECTED } : {}),
    })
    y += height + 2
  })
  // More than the page holds: the classic list says it instead.
  if (y - 2 > HINT_Y) p.unfit = true
}

// ── Link code (d16) ─────────────────────────────────────────────────────────

function code(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'code' }>) {
  p.frame(view)
  const scale = textWidth(l.code, font16x24) * 2 <= 288 ? 2 : 1
  const cw = Math.min(288, textWidth(l.code, font16x24) * scale + 4)
  const ch = 24 * scale + 4
  const boxW = cw + 36
  const boxX = Math.round((W - boxW) / 2)
  p.text(3, {
    x: boxX,
    y: TOP + 6,
    width: boxW,
    height: ch + 28,
    content: ' ',
    brightness: BRIGHTNESS.bright,
    border: { width: 3, color: 15, radius: 14 },
  })
  p.image(Math.round((W - cw) / 2), TOP + 20, cw, ch, `code:${l.code}`, (fb) =>
    drawText(fb, l.code, 2, 2, { font: font16x24, level: INK.full, scale }),
  )
  p.text(4, {
    x: 0,
    y: TOP + ch + 40,
    width: W,
    height: LINE_BOX,
    content: alignCenter(p.m, l.url, W),
    brightness: BRIGHTNESS.bright,
  })
  // The other way in reads as plainly as the address; when the code renews, quieter, last.
  p.text(5, {
    x: 0,
    y: TOP + ch + 40 + LINE_BOX - 4,
    width: W,
    height: LINE_BOX,
    content: alignCenter(p.m, l.note, W),
    brightness: BRIGHTNESS.normal,
  })
  if (l.foot)
    p.text(6, {
      x: 0,
      y: TOP + ch + 40 + 2 * (LINE_BOX - 4),
      width: W,
      height: LINE_BOX,
      content: alignCenter(p.m, l.foot, W),
      brightness: BRIGHTNESS.dim,
    })
}

// ── Panels: an app's money, bracketed (d17) ─────────────────────────────────

function panels(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'panels' }>) {
  p.frame(view)
  const pw = 284
  const ph = lines(4)
  l.panels.slice(0, 2).forEach((panel, i) => {
    const x = i * (pw + 8)
    const content = [
      `┌ ${panel.title.toUpperCase()}`,
      ...panel.rows.map(([k, v]) => withTrail(p.m, `  ${k}`, v, pw)),
    ]
    while (content.length < 3) content.push('')
    p.text(3 + i, {
      x,
      y: TOP,
      width: pw,
      height: ph,
      content: [...content.slice(0, 3), alignRight(p.m, '┘', pw)].map((s) => lensSafe(s)).join('\n'),
      brightness: i === 0 ? BRIGHTNESS.bright : BRIGHTNESS.normal,
    })
  })
  const third = l.panels[2]
  if (third)
    p.text(5, {
      x: 0,
      y: TOP + ph + 4,
      width: W,
      height: LINE_BOX,
      content: fitText(p.m, `${third.title}: ${third.rows.map(([k, v]) => `${k} ${v}`).join(' · ')}`, W),
      brightness: BRIGHTNESS.normal,
    })
}

// ── How to use: the gestures in a box (d18) ─────────────────────────────────

function legend(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'legend' }>) {
  p.frame(view)
  l.lines.forEach(
    (s, i) =>
      void p.text(3 + i, {
        x: 0,
        y: TOP + i * LINE_BOX,
        width: W,
        height: LINE_BOX,
        content: fitText(p.m, s, W),
        brightness: i === 0 ? BRIGHTNESS.bright : BRIGHTNESS.normal,
      }),
  )
  const space = p.m.width(' ') || 5
  const col = (text: string, x: number) => ' '.repeat(Math.max(1, Math.round((x - p.m.width(text)) / space)))
  // The action column starts clear of the widest mark (▲▼ is two glyphs).
  const actionX = Math.max(210, 170 + Math.max(...l.rows.map((r) => p.m.width(r.mark))) + 16)
  const rows = l.rows.map((r) => {
    let s = `  ${r.gesture}`
    s += col(s, 170) + r.mark
    s += col(s, actionX) + r.action
    return lensSafe(s)
  })
  const boxY = TOP + l.lines.length * LINE_BOX + 4
  p.text(5, {
    x: 8,
    y: boxY,
    width: W - 16,
    height: Math.min(HINT_Y - boxY, lines(rows.length)),
    content: rows.join('\n'),
    brightness: BRIGHTNESS.normal,
    border: BOX,
  })
}

// ── Watchlist with its pulse line (d19) ─────────────────────────────────────

function pulse(p: Plan, view: GlassView, l: Extract<LensLayout, { kind: 'pulse' }>) {
  p.frame({ ...view, headerRight: '' }, { headerRightW: W - 130 })
  // The ticker steps every 2 s in its own box, never in the header that names the screen. Offline
  // or stale, that box says so instead: a warning is never traded for prices.
  const warn = view.freshness !== 'live'
  p.text(8, {
    x: 130,
    y: 0,
    width: W - 130,
    height: LINE_BOX,
    content: warn ? alignRight(p.m, view.headerRight, W - 130) : fitText(p.m, l.ticker, W - 130),
    brightness: BRIGHTNESS.bright,
  })
  l.rows.forEach((row, i) => {
    const on = i === l.selected
    p.text(3 + i, {
      x: 0,
      y: TOP + i * LINE_BOX,
      width: W,
      height: LINE_BOX,
      content: withTrail(p.m, pointer(on) + row.text, rowValue(row), W),
      brightness: rowTone(row, on),
      ...(on ? { border: SELECTED } : {}),
    })
  })
}

const BUILD: {
  [K in LensLayout['kind']]: (p: Plan, view: GlassView, l: Extract<LensLayout, { kind: K }>) => void
} = {
  home,
  bars,
  odds,
  strip,
  frame: frameScreen,
  ring: ringScreen,
  detail,
  review,
  ladder,
  swap,
  voice,
  away,
  arc,
  checklist,
  code,
  panels,
  legend,
  pulse,
}

/**
 * The frame plan for a view: its Lens 3.0 template when it has one and images
 * are allowed, otherwise today's classic frame (and the text twin when the
 * glasses refuse images).
 */
export function frameOf(view: GlassView, m: Measure, opts: { images?: boolean } = {}): LensFrame {
  if (opts.images === false) return { ...classicFrame(textOnlyView(view), m), textOnly: true }
  if (!view.layout) return classicFrame(view, m)
  const p = new Plan(m)
  const build = BUILD[view.layout.kind] as (p: Plan, view: GlassView, l: LensLayout) => void
  build(p, view, view.layout)
  const plan = p.done()
  // A template that broke the SDK's page, or couldn't show its words whole, is never sent:
  // the classic frame reads the same.
  if (
    p.unfit ||
    plan.texts.length > 8 ||
    plan.images.length > 4 ||
    plan.images.some((i) => i.width > 288 || i.height > 144 || i.width < 20 || i.height < 20)
  )
    return { ...classicFrame(textOnlyView(view), m), textOnly: true }
  return plan
}
