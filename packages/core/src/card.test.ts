import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CardKindSchema, CardSchema } from './card'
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

test('pairing and public demo menus offer their return path and only available controls', () => {
  assert.deepEqual(
    lensMenu('offline').map((item) => item.id),
    [MENU.help],
  )
  assert.deepEqual(
    lensMenu('pairing').map((item) => item.id),
    [MENU.openDemo, MENU.help],
  )
  assert.deepEqual(
    lensMenu('demo').map((item) => item.id),
    [MENU.home, MENU.linkGlasses, MENU.voice, MENU.help],
  )
  for (const scope of ['offline', 'pairing', 'demo', 'member'] as const) {
    const items = lensMenu(scope)
    assert.equal(new Set(items.map((item) => item.id)).size, items.length)
    assert.ok(items.every((item) => new TextEncoder().encode(item.label).length <= 32))
  }
})
