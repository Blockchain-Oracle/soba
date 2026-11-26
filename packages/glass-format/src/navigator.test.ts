import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Card, SETUP_DEMO_ACTION } from '@soba/core'
import { Navigator } from './navigator'

const ctx = { now: 0, connected: true }
const base: Card = {
  id: 'setup',
  kind: 'setup',
  title: 'Soba',
  body: [{ text: 'Link on your phone', tone: 'normal' }],
  actions: [],
}

test('one tap opens the public demo. Other actions still need a review', () => {
  const sent: string[] = []
  const nav = new Navigator({
    act: (_card, id) => {
      sent.push(id)
      return true
    },
    changed() {},
    exit() {},
  })
  const deck = (id: string) => [{ ...base, actions: [{ id, label: 'Open', confirm: [] }] }]
  nav.setDeck(deck(SETUP_DEMO_ACTION))
  assert.match(nav.view(ctx)!.hint, /read-only demo/i)
  nav.gesture('tap')
  assert.deepEqual(sent, [SETUP_DEMO_ACTION])
  nav.setDeck(deck('some-other-action'))
  nav.gesture('tap')
  assert.match(nav.view(ctx)!.headerLeft, /Review/)
  assert.deepEqual(sent, [SETUP_DEMO_ACTION])
  nav.forgetAccount()
  assert.equal(nav.view(ctx), null)
})

test('demo Home names the public read-only account, including an empty demo', () => {
  const nav = new Navigator({ act: () => false, changed() {}, exit() {} })
  nav.setDeck([{ ...base, kind: 'session', mode: 'live', readOnlyDemo: true }])
  assert.match(nav.view(ctx)!.headerLeft, /Demo · read-only/)
  nav.setDeck([{ ...base, kind: 'session', mode: 'test' }])
  assert.match(nav.view(ctx)!.headerLeft, /Practice/)
})
