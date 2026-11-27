import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Card, CardAction } from '@soba/core'
import { Navigator } from './navigator'

/** The lens by app (R6-6, `20-lens.md`): Home lists apps, one app is Home, New trade, reasons, switching. */

const ctx = { now: 0, connected: true }
const line = (text: string) => ({ text, tone: 'normal' as const })
const session = (mode: 'live' | 'test' = 'test'): Card => ({
  id: 'session',
  kind: 'session',
  title: 'All accounts',
  mode,
  body: [line('2 positions')],
  actions: [],
})
const open = (id: string, label: string): CardAction => ({ id, label, confirm: [line(label)] })
const pick = (app: string, symbol: string): Card => ({
  id: `pick:${app}:${symbol}`,
  kind: 'watch',
  title: symbol,
  app,
  mode: 'test',
  body: [line(symbol)],
  row: { text: `${symbol} · $63,050`, rank: 0 },
  actions: [
    open(`open:${app}:${symbol}:long`, `Long ${symbol} 5x`),
    open(`open:${app}:${symbol}:short`, `Short ${symbol} 5x`),
  ],
})
const position = (app: string, symbol: string): Card => ({
  id: `pos:${app}:${symbol}`,
  kind: 'position',
  title: `${symbol} long 5x`,
  app,
  mode: 'test',
  body: [line('P/L +$12')],
  row: { text: `${symbol} long 5x · +$12 · no stop`, rank: 1 },
  actions: [open(`close:${app}:${symbol}`, `Close ${symbol}`)],
})
const app = (id: string, name: string, extra: Partial<Card> = {}): Card => ({
  id: `app:${id}`,
  kind: 'app',
  title: name,
  app: id,
  mode: 'test',
  stat: '$9,963',
  body: [line('$9,963 total')],
  row: { text: `${name} · $9.96K · 2 positions`, rank: 0 },
  entries: [
    {
      id: `new:${id}`,
      text: 'New trade',
      go: { to: 'pick', title: 'New trade', ids: [`pick:${id}:BTC`, `pick:${id}:ETH`] },
    },
    { id: `pos:${id}:BTC`, text: 'BTC long 5x', go: { to: 'card', id: `pos:${id}:BTC` } },
    { id: `pos:${id}:ETH`, text: 'ETH long 5x', go: { to: 'card', id: `pos:${id}:ETH` } },
    { id: `history:${id}`, text: 'History', go: { to: 'history', app: id } },
  ],
  actions: [],
  ...extra,
})
const deckOf = (...apps: Card[]): Card[] => [
  session(),
  ...apps,
  ...apps.flatMap((a) => [
    position(a.app!, 'BTC'),
    position(a.app!, 'ETH'),
    pick(a.app!, 'BTC'),
    pick(a.app!, 'ETH'),
  ]),
]
const nav = () => {
  const sent: string[] = []
  const n = new Navigator({
    act: (_card, id) => {
      sent.push(id)
      return true
    },
    changed() {},
    exit() {},
  })
  return { n, sent }
}
const body = (n: Navigator) =>
  n
    .view(ctx)!
    .body.map((l) => l.text)
    .join(' | ')

test('one app: Home is its home, headed by the app, its first row New trade', () => {
  const { n } = nav()
  n.setDeck(deckOf(app('bybit', 'Bybit')))
  assert.match(n.view(ctx)!.headerLeft, /^Bybit · Practice/)
  assert.match(n.view(ctx)!.body[0]!.text, /New trade/)
})

test('New trade reaches its review in three taps: New trade, the coin, long or short', () => {
  const { n, sent } = nav()
  n.setDeck(deckOf(app('bybit', 'Bybit')))
  n.gesture('tap')
  assert.match(n.view(ctx)!.headerLeft, /New trade · Bybit/)
  n.gesture('tap')
  assert.match(body(n), /Long BTC 5x/)
  n.gesture('tap')
  assert.match(n.view(ctx)!.headerLeft, /^Review/)
  assert.deepEqual(sent, [])
})

test('several apps: Home lists each app; Detail swipes stay inside the app', () => {
  const { n } = nav()
  n.setDeck(deckOf(app('bybit', 'Bybit'), app('hl', 'Hyperliquid')))
  assert.match(body(n), /Bybit · \$9\.96K/)
  assert.match(body(n), /Hyperliquid/)
  n.gesture('tap')
  assert.match(n.view(ctx)!.headerLeft, /^Bybit · Practice · \$9,963/)
  n.gesture('down')
  n.gesture('tap')
  n.gesture('down')
  n.gesture('down')
  // Two holdings on Bybit: the second swipe stops at its last, never Hyperliquid's.
  assert.match(n.view(ctx)!.headerLeft, /ETH/)
  n.gesture('double')
  assert.match(n.view(ctx)!.headerLeft, /^Bybit/)
})

test('an app that can only read shows its reason first, and Tap says where to fix it', () => {
  const { n } = nav()
  const readOnly = app('okx', 'OKX', {
    off: 'OKX can only read',
    entries: [
      {
        id: 'off:okx',
        text: 'OKX can only read',
        needs: true,
        go: { to: 'say', title: 'OKX', lines: ['OKX can only read', 'Turn on trading on the website'] },
      },
    ],
  })
  n.setDeck(deckOf(readOnly))
  assert.match(n.view(ctx)!.body[0]!.text, /OKX can only read/)
  n.gesture('tap')
  assert.match(body(n), /Turn on trading on the website/)
})

test('switching Real/Practice closes a review: nothing was sent', () => {
  const { n, sent } = nav()
  const deck = deckOf(app('bybit', 'Bybit'))
  n.setDeck(deck)
  n.gesture('tap')
  n.gesture('tap')
  n.gesture('tap')
  assert.match(n.view(ctx)!.headerLeft, /^Review/)
  n.setDeck([session('live'), ...deck.slice(1)])
  assert.match(body(n), /Nothing was sent/)
  n.gesture('tap')
  assert.deepEqual(sent, [])
})

test('the menu: Pause or Resume, Practice or Real, as they are now', () => {
  const { n } = nav()
  n.setDeck(deckOf(app('bybit', 'Bybit')))
  assert.deepEqual(n.menuState(), { paused: false, mode: 'test' })
  n.setDeck([{ ...session(), actions: [open('alerts.unmute', 'Alerts paused · resume')] }])
  assert.equal(n.menuState().paused, true)
})

test('More opens Apps, Today and Accounts, each with its Lens 3.0 picture', () => {
  const { n } = nav()
  const pics = { ...ctx, pictures: true }
  const facts: Card['facts'] = [
    ['Total', '$9,963'],
    ['Ready', '$4,100'],
    ['Open', '2 positions +$12'],
    ['Risk', 'liq 16% · 1 no stop'],
  ]
  n.setDeck([
    { ...session(), todayUsd: 120, day: { points: [0, 40, -10, 120], from: 0, to: 3_600_000 } },
    ...deckOf(
      app('bybit', 'Bybit', { venue: 'bybit', facts }),
      app('binance', 'Binance', { venue: 'binance', facts }),
    ).slice(1),
  ])
  // Down Home's rows to More, then open it.
  for (let i = 0; i < 12 && !/▶ More/.test(body(n)); i++) n.gesture('down')
  assert.match(body(n), /▶ More/)
  n.gesture('tap')
  assert.match(body(n), /Apps.*Today.*Accounts/)
  // Apps: the strip with every app; Tap opens the one in front.
  n.gesture('tap')
  assert.equal(n.view(pics)!.layout?.kind, 'strip')
  n.gesture('tap')
  assert.match(n.view(ctx)!.headerLeft, /^Bybit/)
  n.gesture('double')
  n.gesture('double')
  // Today: the day arc.
  n.gesture('down')
  n.gesture('tap')
  assert.equal(n.view(pics)!.layout?.kind, 'arc')
  assert.match(n.view(ctx)!.headerLeft, /^Today \+\$120/)
  n.gesture('double')
  // Accounts: an app's money as panels; swipe for the next app.
  n.gesture('down')
  n.gesture('tap')
  assert.equal(n.view(pics)!.layout?.kind, 'panels')
  assert.match(n.view(ctx)!.headerLeft, /^Bybit/)
  n.gesture('down')
  assert.match(n.view(ctx)!.headerLeft, /^Binance/)
})
