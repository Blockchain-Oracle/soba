import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { liquidationDistancePct } from '../venues/types'
import { decodeAction, encodeAction } from './positions'

describe('liquidation distance', () => {
  it('measures a long against a falling price', () => {
    assert.equal(liquidationDistancePct('long', 100, 90)?.toFixed(2), '10.00')
  })
  it('measures a short against a rising price', () => {
    assert.equal(liquidationDistancePct('short', 100, 115)?.toFixed(2), '15.00')
  })
  it('treats a missing liquidation price as no risk', () => {
    assert.equal(liquidationDistancePct('long', 100, null), null)
  })
  it('never goes negative past the liquidation price', () => {
    assert.equal(liquidationDistancePct('long', 80, 90), 0)
  })
})

describe('action ids', () => {
  it('round-trips every preset', () => {
    for (const action of [
      { kind: 'close', instrument: 'ETH', side: 'long', percent: 50 },
      { kind: 'margin', instrument: 'BTC/USDT:USDT', side: 'short', deltaUsd: -25 },
      { kind: 'stop', instrument: 'SOL/USDT:USDT', side: 'long', distancePct: 2 },
      { kind: 'clearStop', instrument: 'SOL', side: 'short' },
    ] as const) {
      assert.deepEqual(decodeAction(encodeAction('conn-1', action)), { connectionId: 'conn-1', action })
    }
  })
  it('rejects sizes that are not presets, so a tampered id cannot place an odd order', () => {
    assert.equal(decodeAction('conn-1|close|ETH|long|37'), null)
    assert.equal(decodeAction('conn-1|margin|ETH|long|5000'), null)
    assert.equal(decodeAction('conn-1|stop|ETH|short|0.1'), null)
    assert.equal(decodeAction('conn-1|withdraw|ETH|long|100'), null)
  })
  it('rejects a missing or unknown side and old four-part ids', () => {
    assert.equal(decodeAction('conn-1|close|ETH|sideways|50'), null)
    assert.equal(decodeAction('conn-1|close|ETH|50'), null)
  })
})
