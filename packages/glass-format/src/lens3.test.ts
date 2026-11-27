import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Card } from '@soba/core'
import { SAMPLES } from './dev-samples'
import { CAPTURE_ID, classicFrame } from './frame'
import {
  checklistLayout,
  codeLayout,
  detailLayout,
  frameLayout,
  legendLayout,
  listLayout,
  pulseLayout,
  reviewLayout,
  stripLayout,
} from './lens3-screens'
import { lensMeasure } from './measure'
import { Navigator } from './navigator'
import { HELP_PAGES } from './screens'
import { frameOf } from './templates'

test('every template fits the G2 page: ≤ 8 text boxes, ≤ 4 images within 20–288 × 20–144, one input box', () => {
  for (const { name, view } of SAMPLES) {
    const frame = frameOf(view, lensMeasure)
    assert.notEqual(frame.geometry, classicFrame(view, lensMeasure).geometry, `${name} fell back to classic`)
    assert.ok(frame.texts.length <= 8, `${name}: ${frame.texts.length} text boxes`)
    assert.ok(frame.images.length <= 4, `${name}: ${frame.images.length} images`)
    for (const img of frame.images) {
      assert.ok(
        img.width >= 20 && img.width <= 288 && img.height >= 20 && img.height <= 144,
        `${name}: ${img.name}`,
      )
    }
    const ids = [...frame.texts.map((t) => t.id), ...frame.images.map((i) => i.id)]
    assert.equal(new Set(ids).size, ids.length, `${name}: duplicate ids`)
    assert.ok(
      frame.texts.some((t) => t.id === CAPTURE_ID),
      `${name}: no input box`,
    )
    for (const t of frame.texts)
      assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.width <= 576 && t.y + t.height <= 288 + 8, name)
  }
})

test('with images refused, a template reads as its text twin (the classic frame)', () => {
  for (const { view } of SAMPLES) {
    const frame = frameOf(view, lensMeasure, { images: false })
    assert.equal(frame.images.length, 0)
    assert.equal(frame.texts.length, 7)
  }
})

const position = (id: string, pct: number, stop: boolean): Card => ({
  id,
  kind: 'position',
  title: 'ETH short 25x · Hyperliquid',
  body: [{ text: 'P/L +$1.0M', tone: 'bright' }],
  actions: [],
  row: { text: 'ETH short 25x · 4.8% from liq', rank: pct, gauge: { kind: 'liq', pct, stop } },
  facts: [
    ['Mark', '$3,412.6'],
    ['To liq', `${pct}%`],
  ],
})

test('positions list as bars: fuller nearer liquidation, "no stop" flagged', () => {
  const cards = [position('a', 4.8, false), position('b', 31, true)]
  const entries = cards.map((c) => ({
    id: c.id,
    text: c.row?.text ?? '',
    go: { to: 'card' as const, id: c.id },
  }))
  const found = listLayout(entries, 0, (id) => cards.find((c) => c.id === id))
  assert.equal(found?.layout.kind, 'bars')
  const rows = found?.layout.rows ?? []
  assert.ok((rows[0]?.fill ?? 0) > (rows[1]?.fill ?? 1))
  assert.equal(rows[0]?.tag, 'no stop')
  assert.equal(rows[1]?.tag, undefined)
  // Drawn: one bar tile per row, beside the words.
  const view = {
    headerLeft: 'Needs you',
    headerRight: '',
    body: [],
    hint: 'Tap: open',
    freshness: 'live' as const,
  }
  const frame = frameOf({ ...view, layout: found?.layout }, lensMeasure)
  assert.equal(frame.images.length, 2)
})

test('Detail: the ring inside the warning distance, chart and table outside it', () => {
  assert.equal(detailLayout(position('a', 4.8, false))?.kind, 'ring')
  assert.equal(detailLayout(position('b', 31, true))?.kind, 'detail')
})

test('a stop review becomes the ladder; a close review keeps its sizes and change', () => {
  const stop = reviewLayout(
    { review: { rows: [], levels: [{ label: 'LIQ 109K', price: 109_300, key: true }], mark: 91_230 } },
    null,
  )
  assert.equal(stop?.kind, 'ladder')
  const close = reviewLayout(
    {
      tag: '50%',
      review: { rows: [{ label: 'Size', before: '6,984', after: '3,492 ETH' }], price: 'Near $3,412' },
    },
    { options: [{ tag: '25%' }, { tag: '50%' }, { tag: '100%' }], index: 1 },
  )
  assert.equal(close?.kind, 'review')
  assert.deepEqual(close?.kind === 'review' ? close.sizes : null, {
    options: ['25%', '50%', '100%'],
    selected: 1,
  })
})

test('a shortcut proposal counts down with Skip first; nothing fires on its own', () => {
  const now = 1_000_000
  const proposal: Card = {
    id: 'p',
    kind: 'alert',
    title: 'Protect ETH',
    body: [
      { text: 'ETH short hit +63% on margin', tone: 'bright' },
      { text: 'Suggests: close 25%', tone: 'normal' },
    ],
    actions: [],
    skip: 'skip',
    asOf: now - 12_000,
    expiresAt: now + 18_000,
  }
  const layout = frameLayout(proposal, 0, now)
  assert.equal(layout?.style, 'countdown')
  assert.equal(layout?.choices[0], 'Skip this trade')
  assert.equal(layout?.left, 18)
  assert.equal(layout?.total, 30)
})

const view = (layout: NonNullable<ReturnType<typeof pulseLayout>> | Card['body'] | object) => ({
  headerLeft: 'Test',
  headerRight: '',
  body: [],
  hint: 'Double-tap: back',
  freshness: 'live' as const,
  layout: layout as never,
})
/** A template that drew (not the classic fallback) and stayed inside the page. */
const drawn = (v: ReturnType<typeof view>) => {
  const frame = frameOf(v, lensMeasure)
  assert.equal(frame.textOnly ?? false, false)
  return frame
}

test('Watchlist: coins split into symbol, price and move; the pulse line runs through them', () => {
  const entries = [
    { id: 'watch:coin:BTC', text: 'BTC · $63,050 · +2.1%' },
    { id: 'watch:coin:ETH', text: 'ETH · $3,412 · -1.2%' },
    { id: 'watch:m:1', text: 'Yes 62c · Fed cuts in Dec' },
  ]
  const layout = pulseLayout(entries, 1)
  assert.equal(layout?.rows[0]?.value, '$63,050')
  assert.equal(layout?.rows[1]?.tag, '-1.2%')
  assert.equal(layout?.rows[2]?.text, 'Yes 62c · Fed cuts in Dec')
  assert.match(layout?.ticker ?? '', /BTC ▲2\.1%.*ETH ▼1\.2%/)
  assert.equal(layout?.selected, 1)
  if (layout) drawn(view(layout))
  assert.equal(pulseLayout([{ id: 'x', text: 'Trending' }], 0), undefined)
})

test('New trade: every app on the strip with its state; the caret on the one in front', () => {
  const app = (id: string, title: string, extra: Partial<Card> = {}): Card => ({
    id: `app:${id}`,
    kind: 'app',
    title,
    venue: id as Card['venue'],
    stat: '$2.47M',
    body: [],
    actions: [],
    row: { text: `${title} · $2.47M · 3 positions`, rank: 1 },
    ...extra,
  })
  const apps = [
    app('hyperliquid', 'Hyperliquid', {
      row: { text: 'Hyperliquid · $2.47M · 3 positions', rank: 1, needs: true },
    }),
    app('bybit', 'Bybit', { off: 'Practice only' }),
  ]
  const layout = stripLayout(apps, 0)
  assert.deepEqual(
    layout?.apps.map((a) => a.state),
    ['act', 'off'],
  )
  assert.deepEqual(layout?.lines, ['Hyperliquid · $2.47M', '3 positions'])
  assert.deepEqual(stripLayout(apps, 1)?.lines, ['Bybit · $2.47M', 'Practice only'])
  if (layout) drawn(view(layout))
})

test('Shortcuts: three to a page with the count; How to use: only the gesture page is a legend', () => {
  const items = Array.from({ length: 5 }, (_, i) => ({
    id: `s${i}`,
    name: `Shortcut ${i}`,
    sentence: 'When ETH liq under 5% → close 50%',
    on: i !== 2,
  }))
  const list = checklistLayout(items, 4)
  assert.equal(list?.page, '5-5/5')
  assert.equal(list?.selected, 0)
  assert.equal(checklistLayout(items, 1)?.rows.length, 2)
  if (list) drawn(view(list))
  const legend = legendLayout(HELP_PAGES[0] ?? [])
  assert.equal(legend?.rows.length, 4)
  if (legend) drawn(view(legend))
  assert.equal(legendLayout(HELP_PAGES[1] ?? []), undefined)
})

test('Before linking: the code in its box, where to type it, and the other way in', () => {
  const card: Card = {
    id: 'setup',
    kind: 'setup',
    title: 'Sōba',
    body: [
      { text: 'Link · usesoba.xyz/link · XGFT NAE5', tone: 'bright' },
      { text: 'Try · tap · practice, no sign-up', tone: 'normal' },
      { text: 'A new code every 10 min', tone: 'dim' },
    ],
    actions: [],
  }
  const layout = codeLayout(card)
  assert.equal(layout?.code, 'XGFT NAE5')
  assert.equal(layout?.url, 'usesoba.xyz/link')
  assert.equal(layout?.foot, 'A new code every 10 min')
  if (layout) drawn(view(layout))
  assert.equal(
    codeLayout({ ...card, body: [{ text: 'Link · getting your code...', tone: 'bright' }] }),
    undefined,
  )
})

test('More lists Shortcuts once there are some, and the list reads as the checklist', () => {
  const nav = new Navigator({ act: () => false, changed() {}, exit() {} })
  nav.setDeck([{ id: 'session', kind: 'session', title: 'All accounts', body: [], actions: [], stat: '$1' }])
  nav.setShortcuts([
    { id: 'a', name: 'Protect ETH', sentence: 'When ETH liq under 5% → close 50%', on: true },
  ])
  const ctx = { now: 0, connected: true, pictures: true }
  // Home → More (the last row) → Shortcuts (the first item).
  for (let i = 0; i < 10; i++) nav.gesture('down')
  nav.gesture('tap')
  assert.match(
    nav
      .view(ctx)
      ?.body.map((l) => l.text)
      .join('|') ?? '',
    /Shortcuts/,
  )
  nav.gesture('tap')
  const v = nav.view(ctx)
  assert.equal(v?.layout?.kind, 'checklist')
  assert.match(v?.headerLeft ?? '', /Shortcuts · 1 on/)
})

test('a call that can be copied arrives as a frame: Skip first, then Review, in the call picture', () => {
  const nav = new Navigator({ act: () => false, changed() {}, exit() {} })
  nav.setDeck([{ id: 'session', kind: 'session', title: 'All accounts', body: [], actions: [], stat: '$1' }])
  const copy = {
    id: 'copy|c1|a',
    label: 'Copy $20 on Bybit',
    confirm: [{ text: 'Open BTC long 5x', tone: 'bright' as const }],
  }
  const ignore = {
    id: 'ignore|c1',
    label: 'Ignore this call',
    confirm: [{ text: 'Ignore this call?', tone: 'bright' as const }],
  }
  nav.showInterrupt({
    id: 'call:c1',
    kind: 'call',
    title: 'Telegram call',
    body: [
      { text: 'BTC long 5x · now 95,000', tone: 'bright' },
      { text: 'entry 94,800 · stop 92,000', tone: 'normal' },
    ],
    actions: [copy, ignore],
  })
  const v = nav.view({ now: 0, connected: true, pictures: true })
  const text = v?.body.map((l) => l.text).join('|') ?? ''
  assert.match(text, /▶ Skip this call/)
  assert.match(text, /Review this call/)
  assert.equal(v?.layout?.kind, 'frame')
  assert.equal(v?.layout?.kind === 'frame' ? v.layout.style : '', 'call')
})
