import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lensSafe } from '@soba/glass-format'
import { liquidationDistancePct, type Position } from '../venues/types'
import { decodeAction, encodeAction, positionCard, venueWords } from './positions'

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

/** A NEAR short: 420 at $3.00, the price now $2.90 (+$42 open), as in the spec's examples. */
function near(over: Partial<Position> = {}): Position {
  return {
    connectionId: 'c1',
    venue: 'hyperliquid',
    mode: 'test',
    symbol: 'NEAR',
    instrument: 'NEAR',
    side: 'short',
    size: 420,
    sizeDecimals: 1,
    entryPrice: 3,
    markPrice: 2.9,
    unrealizedPnlUsd: 42,
    returnOnMargin: 0.1,
    leverage: 20,
    marginMode: 'cross',
    liquidationPrice: 3.4,
    liquidationDistancePct: 17,
    stopPrice: null,
    takeProfitPrice: null,
    asOf: 0,
    ...over,
  }
}

const lines = (w: { confirm: { text: string }[] }) => w.confirm.map((l) => l.text)

describe('reviews answer the wearer in dollars (round 3)', () => {
  it('a close: what, how much in dollars, the P/L it takes, where', () => {
    const w = venueWords(near(), { kind: 'close', instrument: 'NEAR', side: 'short', percent: 25 })
    assert.deepEqual(lines(w), [
      'Close 25% of NEAR short',
      '105 NEAR · ~$305 at market',
      'Est. P/L +$10.50 before fees',
      'Hyperliquid',
    ])
  })

  it('a stop: where and how far, what it covers, what happens if it fires', () => {
    const w = venueWords(near(), {
      kind: 'stop',
      instrument: 'NEAR',
      side: 'short',
      distancePct: 2,
      price: 2.96,
      size: 420,
    })
    assert.deepEqual(lines(w), [
      'Set NEAR short stop at $2.96 (2.1% away)',
      'All 420 NEAR · ~$1,218 · Hyperliquid',
      'If hit: est. P/L +$16.80',
    ])
  })

  it('moves the account to its own line when a tag makes the size line too long', () => {
    const w = venueWords(
      near(),
      { kind: 'stop', instrument: 'NEAR', side: 'short', distancePct: 2, price: 2.96, size: 420 },
      'Hyperliquid · …4f2a9c',
    )
    assert.equal(lines(w).length, 4)
    assert.equal(lines(w)[2], 'Hyperliquid · …4f2a9c')
    assert.equal(lines(w)[3], 'If hit: est. P/L +$16.80')
    for (const line of lines(w)) assert.ok(lensSafe(line).length <= 40, line)
  })
})

describe('a position card keeps every action within 8', () => {
  it('isolated, with a stop and a target: the part closes share a row, margin stays both ways', () => {
    const card = positionCard(near({ marginMode: 'isolated', stopPrice: 3.2, takeProfitPrice: 2.5 }))
    const ids = card.actions.flatMap((a) => [a.id, ...(a.variants ?? []).map((v) => v.id)])
    assert.ok(card.actions.length <= 8)
    assert.ok(
      ids.some((id) => /\|margin\|.*\|-/.test(id)),
      'remove margin is offered',
    )
    assert.ok(
      ids.some((id) => /\|margin\|.*\|\d/.test(id) && !/\|-/.test(id)),
      'add margin is offered',
    )
    for (const kind of ['clearStop', 'clearTarget'])
      assert.ok(
        ids.some((id) => id.includes(`|${kind}|`)),
        kind,
      )
    assert.equal(ids.filter((id) => id.includes('|close|')).length, 3, 'all three closes reachable')
    assert.ok(
      ids.some((id) => id.includes('|leverage|')),
      'leverage is offered',
    )
  })
  it('leverage swipes the steps nearest the one in use, the one below first', () => {
    const card = positionCard(near({ leverage: 5 }))
    const lev = card.actions.find((a) => a.id.includes('|leverage|'))
    assert.ok(lev)
    assert.match(lev.label, /5x to 3x/)
    const all = [lev.id, ...(lev.variants ?? []).map((v) => v.id)].map((id) => Number(id.split('|').pop()))
    assert.deepEqual(
      all.sort((a, b) => a - b),
      [2, 3, 10, 20],
    )
  })
  it('a cross position keeps one row per close', () => {
    const card = positionCard(near())
    assert.equal(card.actions.filter((a) => a.id.includes('|close|')).length, 3)
  })
})
