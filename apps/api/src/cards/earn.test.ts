import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decodeEarnLens, encodeEarnLens } from './earn'

describe('lens Earn moves', () => {
  it('round-trips a product key with any characters in it', () => {
    const id = encodeEarnLens('c1', 'flex-USDT|odd:key', 'withdraw', 100)
    assert.deepEqual(decodeEarnLens(id), {
      connectionId: 'c1',
      key: 'flex-USDT|odd:key',
      action: 'withdraw',
      part: 100,
    })
  })
  it('takes only the lens parts and the two moves, never a tampered one', () => {
    for (const bad of [
      'earn|c1|hlp|deposit|30',
      'earn|c1|hlp|faucet|25',
      'earn|c1|hlp|deposit',
      'earn||hlp|deposit|25',
    ])
      assert.equal(decodeEarnLens(bad), null, bad)
  })
})
