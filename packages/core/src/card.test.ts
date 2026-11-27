import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Card, CardKindSchema, CardSchema, fitCard } from './card'
import { lensMenu, MENU } from './constants'

test('an unfamiliar card is readable but cannot run any of its controls', () => {
  const future = {
    id: 'sample',
    kind: 'new-order-ticket',
    title: 'Order',
    mode: 'test',
    body: [{ text: 'Order ready', tone: 'bright' }],
    actions: [{ id: 'buy', label: 'Buy', confirm: [] }],
    skip: 'cancel',
    opens: 'balance',
    hint: 'Tap to buy',
  }
  assert.equal(CardKindSchema.parse(future.kind), 'notice')
  assert.deepEqual(CardSchema.parse(future), {
    id: 'sample',
    kind: 'notice',
    title: 'Order',
    mode: 'test',
    body: future.body,
    actions: [],
  })
  assert.equal(CardSchema.safeParse({ ...future, kind: 123 }).success, false)
  assert.equal(CardSchema.safeParse({ ...future, kind: 'position', actions: [null] }).success, false)
})

test('pairing and Try menus offer their way on and only available controls', () => {
  assert.deepEqual(
    lensMenu('offline').map((item) => item.id),
    [MENU.help],
  )
  assert.deepEqual(
    lensMenu('pairing').map((item) => item.id),
    [MENU.openTry, MENU.help],
  )
  // Trying: everything a member has, with Link my glasses in place of Switch to Real.
  assert.deepEqual(
    lensMenu('try').map((item) => item.id),
    [MENU.home, MENU.newTrade, MENU.activity, MENU.voice, MENU.pause, MENU.linkGlasses, MENU.help],
  )
  for (const scope of ['offline', 'pairing', 'try', 'member'] as const) {
    const items = lensMenu(scope)
    assert.equal(new Set(items.map((item) => item.id)).size, items.length)
    assert.ok(items.every((item) => new TextEncoder().encode(item.label).length <= 32))
  }
})

test('a card over the lens limits is trimmed to fit, never dropped', () => {
  const long = 'Will the Federal Reserve cut rates at the December 2026 meeting? Yes'
  const card = {
    id: 'watchlist',
    kind: 'watch',
    title: 'Watchlist',
    body: [{ text: '30 watched', tone: 'bright' }],
    actions: [],
    entries: Array.from({ length: 30 }, (_, i) => ({
      id: `watch:${i}`,
      text: i === 0 ? long : `COIN${i}`,
      go: { to: 'pick', title: 'BTC', ids: Array.from({ length: 12 }, (_, j) => `pick:${j}`) },
    })),
  } as unknown as Card
  assert.equal(CardSchema.safeParse(card).success, false)
  const fitted = fitCard(card)
  assert.equal(CardSchema.safeParse(fitted).success, true)
  assert.equal(fitted.entries?.length, 24)
  assert.equal(fitted.entries?.[0]?.text.length, 60)
  assert.ok(fitted.entries?.[0]?.text.endsWith('…'))
  const go = fitted.entries?.[0]?.go
  assert.equal(go?.to === 'pick' && go.ids.length, 8)
  // The original is untouched, and a card that fits comes back as itself.
  assert.equal(card.entries?.length, 30)
  assert.equal(fitCard(fitted), fitted)
})
