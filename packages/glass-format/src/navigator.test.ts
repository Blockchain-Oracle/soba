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

test('blocked sole action and a pause or removal during review dispatch nothing', () => {
  for (const change of ['blocked', 'removed', 'sole'] as const) {
    let dispatched = 0
    const nav = new Navigator({
      act: () => {
        dispatched++
        return true
      },
      changed() {},
      exit() {},
    })
    const action = {
      id: 'close:bybit',
      label: 'Close half',
      confirm: [{ text: 'Close half of BTC', tone: 'normal' as const }],
    }
    const blocked = {
      id: 'paused',
      copy: 'Trading is paused on Bybit',
      fix: 'resume:bybit' as const,
      fixCopy: 'Resume',
      show: 'dim' as const,
      app: 'bybit' as const,
      network: 'practice' as const,
      connectionId: 'bybit',
    }
    const card: Card = {
      ...base,
      id: 'position',
      kind: 'position',
      app: 'bybit',
      row: { text: 'BTC long', rank: 1 },
      actions: [change === 'sole' ? { ...action, blocked } : action],
    }
    const home: Card = { ...base, id: 'home', kind: 'session' }
    // One app: Home is its home, so the position is a Home row (Tap: Detail, Tap: review).
    const app: Card = {
      ...base,
      id: 'app:bybit',
      kind: 'app',
      app: 'bybit',
      entries: [{ id: 'position', text: 'BTC long', go: { to: 'card', id: 'position' } }],
    }
    nav.setDeck([home, app, card])
    nav.gesture('tap')
    nav.gesture('tap')
    if (change !== 'sole') {
      // The single-card detail opens a review on tap.
      assert.match(nav.view(ctx)!.headerLeft, /^Review/)
      nav.setDeck([home, app, { ...card, actions: change === 'removed' ? [] : [{ ...action, blocked }] }])
      nav.gesture('tap')
    }
    assert.equal(dispatched, 0, change)
    assert.match(
      nav
        .view(ctx)!
        .body.map((l) => l.text)
        .join(' '),
      change === 'removed' ? /no longer available/ : /Trading is paused on Bybit/,
    )
    nav.forgetAccount()
  }
})
