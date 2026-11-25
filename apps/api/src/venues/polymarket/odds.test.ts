import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { displayPrice } from './odds'

describe('Polymarket displayed price', () => {
  it('is the midpoint while the spread is tight', () => {
    assert.ok(Math.abs((displayPrice({ bid: 0.6, ask: 0.62, last: 0.5 }) ?? 0) - 0.61) < 1e-9)
  })

  it('is the last trade when the spread is wide and that trade sits inside the book', () => {
    assert.equal(displayPrice({ bid: 0.4, ask: 0.6, last: 0.45 }), 0.45)
  })

  it('ignores a stale last trade outside the book (seen live: No bid 84.5¢, ask 97.1¢, last 2.5¢)', () => {
    assert.ok(Math.abs((displayPrice({ bid: 0.845, ask: 0.971, last: 0.025 }) ?? 0) - 0.908) < 1e-9)
  })

  it('falls back to the last trade with one side of the book empty', () => {
    assert.equal(displayPrice({ bid: 0.3, last: 0.32 }), 0.32)
  })
})
