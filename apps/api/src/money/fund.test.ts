import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decodeFund, encodeFund } from './fund'

describe('Add money action ids', () => {
  it('round-trips a practice top-up and a move from Funding', () => {
    const topUp = { connectionId: 'c1', kind: 'topup' } as const
    assert.deepEqual(decodeFund(encodeFund(topUp)), topUp)
    const move = { connectionId: 'c1', kind: 'funding', coin: 'USDT', amountUsd: 250.5 } as const
    assert.deepEqual(decodeFund(encodeFund(move)), move)
  })

  it('refuses ids that could carry a wrong amount or coin', () => {
    for (const bad of [
      'fund|c1|funding|USDT|0',
      'fund|c1|funding|USDT|-5',
      'fund|c1|funding|USDT|1.001',
      'fund|c1|funding|usdt|10',
      'fund|c1|funding|USDT',
      'fund||topup',
      'move|c1|perps|10',
    ])
      assert.equal(decodeFund(bad), null, bad)
  })
})
