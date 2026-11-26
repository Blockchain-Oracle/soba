import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { SubscriptionClient } from '@nktkas/hyperliquid'
import { StreamSlots, USER_SLOTS } from './clients'

/** A budget with a fake socket; records who streams and who polls. */
function budget(slots = USER_SLOTS) {
  const pool = new StreamSlots(() => ({}) as SubscriptionClient, slots)
  const state = new Map<string, 'stream' | 'poll'>()
  const claim = (user: string, priority: 'glasses' | 'viewer' | 'background') => {
    state.set(user, 'poll')
    return pool.claim(
      user,
      priority,
      () => state.set(user, 'stream'),
      () => state.set(user, 'poll'),
    )
  }
  return { pool, state, claim }
}

const addr = (n: number) => `0x${n.toString(16).padStart(40, '0')}`

describe('Hyperliquid stream slots', () => {
  it('streams the first ten users and has the eleventh poll', () => {
    const { pool, state, claim } = budget()
    for (let n = 0; n <= USER_SLOTS; n++) claim(addr(n), 'viewer')
    assert.equal(pool.streaming().length, USER_SLOTS)
    assert.equal(state.get(addr(USER_SLOTS)), 'poll')
  })

  it('gives a slot to glasses, taking it from the lowest priority', () => {
    const { pool, state, claim } = budget(2)
    claim(addr(1), 'viewer')
    claim(addr(2), 'background')
    claim(addr(3), 'glasses')
    assert.equal(state.get(addr(3)), 'stream')
    assert.equal(state.get(addr(2)), 'poll')
    assert.equal(state.get(addr(1)), 'stream')
    assert.equal(pool.streaming().length, 2)
  })

  it('hands a freed slot to the next in line', () => {
    const { state, claim } = budget(1)
    const first = claim(addr(1), 'viewer')
    claim(addr(2), 'viewer')
    assert.equal(state.get(addr(2)), 'poll')
    first.release()
    assert.equal(state.get(addr(2)), 'stream')
  })

  it('keeps the holder on a tie, so slots don’t flap between equals', () => {
    const { state, claim } = budget(1)
    claim(addr(1), 'viewer')
    claim(addr(2), 'viewer')
    assert.equal(state.get(addr(1)), 'stream')
    assert.equal(state.get(addr(2)), 'poll')
  })

  it('lets two watches of the same address share one slot', () => {
    const { pool, claim } = budget(1)
    claim(addr(1), 'viewer')
    claim(addr(1).toUpperCase().replace('0X', '0x'), 'glasses')
    assert.deepEqual(pool.streaming(), [addr(1)])
  })

  it('moves a slot when someone puts their glasses on', () => {
    const { state, claim } = budget(1)
    claim(addr(1), 'viewer')
    const second = claim(addr(2), 'background')
    second.setPriority('glasses')
    assert.equal(state.get(addr(2)), 'stream')
    assert.equal(state.get(addr(1)), 'poll')
  })
})
