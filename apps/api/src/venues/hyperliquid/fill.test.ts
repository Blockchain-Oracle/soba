import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fillEffect } from './watch'

/** Hyperliquid fills say what they did: `dir` plus the position before (`startPosition`, signed). */
describe('fill effect', () => {
  it('names opens, adds, reduces, closes and flips', () => {
    assert.deepEqual(fillEffect('Open Long', 0, 1), { effect: 'opened', positionSide: 'long' })
    assert.deepEqual(fillEffect('Open Short', -2, 1), { effect: 'added', positionSide: 'short' })
    assert.deepEqual(fillEffect('Close Long', 3, 1), { effect: 'reduced', positionSide: 'long' })
    assert.deepEqual(fillEffect('Close Short', -420, 420), { effect: 'closed', positionSide: 'short' })
    assert.deepEqual(fillEffect('Long > Short', 1, 2), { effect: 'flipped', positionSide: 'long' })
  })
  it('calls a close complete only at the same size: 99.99 of 100 BTC leaves 0.01 open', () => {
    assert.deepEqual(fillEffect('Close Long', 100, 99.99), { effect: 'reduced', positionSide: 'long' })
    assert.deepEqual(fillEffect('Close Long', 100, 100), { effect: 'closed', positionSide: 'long' })
  })
  it('says nothing for spot fills or an unknown direction', () => {
    assert.deepEqual(fillEffect('Buy', 0, 1), {})
    assert.deepEqual(fillEffect(undefined, 0, 1), {})
  })
})
