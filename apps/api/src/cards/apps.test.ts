import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Card, Condition } from '@soba/core'
import { appCard, reasonHere } from './apps'

const off: Condition = {
  id: 'read-only',
  copy: 'Trading is off on Bybit',
  fix: null,
  fixCopy: 'Enable trading',
  show: 'dim',
  app: 'bybit',
  network: 'practice',
}
const holding = (id: string, text: string): Card => ({
  id,
  kind: 'position',
  title: text,
  body: [{ text, tone: 'normal' }],
  row: { text, rank: 1 },
  actions: [],
})
const base = {
  conn: { id: 'c1', venue: 'bybit' as const, mode: 'test' as const },
  name: 'Bybit',
  valueUsd: 1234,
  freeUsd: 1000,
  main: { kind: 'trade' as const, picks: ['pick:c1:BTC'] },
  holdings: [holding('pos:1', 'BTC long 5x · +$12 · no stop')],
  rank: 0,
}

describe('An app’s home on the lens', () => {
  it('starts with New trade, then Protect, its holdings, and History last', () => {
    const card = appCard({
      ...base,
      blocked: null,
      protect: { count: 1, card: 'bulk', action: 'bulk:protect:c1' },
    })
    assert.deepEqual(
      card.entries?.map((e) => e.text),
      ['New trade', 'Protect 1 without a stop', 'BTC long 5x · +$12 · no stop', 'History'],
    )
    assert.equal(card.row?.text, 'Bybit · $1.23K · 1 position')
  })

  it('an app that can’t trade says why first, without its own name, and offers no Protect', () => {
    const card = appCard({
      ...base,
      blocked: off,
      protect: { count: 1, card: 'bulk', action: 'bulk:protect:c1' },
    })
    const [first] = card.entries ?? []
    assert.equal(first?.text, 'Trading is off')
    assert.deepEqual(first?.go, {
      to: 'say',
      title: 'Bybit',
      lines: ['Trading is off on Bybit', 'Enable trading on the website'],
    })
    assert.ok(!card.entries?.some((e) => e.text.startsWith('Protect')))
    assert.equal(card.row?.text, 'Bybit · $1.23K · Trading is off')
  })

  it('says a reason inside its app without the app', () => {
    assert.equal(reasonHere('Bybit can only read', 'bybit'), 'Can only read')
    assert.equal(reasonHere('Trading is paused on Bybit', 'bybit'), 'Trading is paused')
  })
})
