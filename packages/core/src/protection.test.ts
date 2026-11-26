import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Position, VenueOrder } from './portfolio'
import { liquidationProtection, protectedBeforeLiquidation } from './protection'

const p: Position = {
  connectionId: 'a',
  venue: 'hyperliquid',
  mode: 'test',
  symbol: 'BTC',
  instrument: 'BTC',
  side: 'long',
  size: 1,
  entryPrice: 100,
  markPrice: 100,
  unrealizedPnlUsd: 0,
  returnOnMargin: 0,
  leverage: 5,
  marginMode: 'cross',
  liquidationPrice: 80,
  liquidationDistancePct: 20,
  stopPrice: 90,
  takeProfitPrice: null,
  asOf: 100,
}
const order = (patch: Partial<VenueOrder> = {}): VenueOrder => ({
  connectionId: 'a',
  venue: 'hyperliquid',
  mode: 'test',
  orderId: 's1',
  symbol: 'BTC',
  instrument: 'BTC',
  side: 'sell',
  kind: 'stop',
  price: null,
  triggerPrice: 90,
  size: 1,
  reduceOnly: true,
  placedAt: 100,
  ...patch,
})
const cover = (orders: VenueOrder[], position = p) => liquidationProtection(position, orders, 1000, 500)

describe('stop evidence before liquidation', () => {
  it('requires full remaining coverage, summing distinct stops without rounding up a missing lot', () => {
    assert.ok(cover([order()]))
    assert.equal(cover([order({ size: 0.999999 })]), undefined)
    assert.equal(cover([order({ size: 0.5 }), order({ size: 0.5 })]), undefined)
    assert.equal(
      cover([order({ size: 0.5 }), order({ orderId: 's2', size: 0.5, triggerPrice: 85 })])?.triggerPrice,
      85,
    )
    assert.equal(cover([order({ size: 0 })]), undefined)
    assert.ok(cover([order({ size: 0, closesPosition: true })]))
  })
  it('does not borrow another account, network, market, direction or opening order', () => {
    for (const patch of [
      { connectionId: 'b' },
      { mode: 'live' as const },
      { venue: 'bybit' as const },
      { instrument: 'ETH' },
      { side: 'buy' as const },
      { kind: 'target' as const },
      { reduceOnly: false },
      { triggerPrice: 80 },
      { triggerPrice: 100 },
      { triggerPrice: Number.NaN },
    ])
      assert.equal(cover([order(patch)]), undefined, JSON.stringify(patch))
  })
  it('accepts stop-limits only when executable at the trigger and still ahead of liquidation', () => {
    assert.equal(cover([order({ price: 95 })]), undefined)
    assert.equal(cover([order({ price: 79 })]), undefined)
    assert.equal(cover([order({ triggerExecution: 'limit', price: null })]), undefined)
    assert.equal(cover([order({ triggerExecution: 'unknown' })]), undefined)
    assert.ok(cover([order({ price: 89 })]))
    const short = { ...p, side: 'short' as const, liquidationPrice: 120 }
    assert.equal(cover([order({ side: 'buy', triggerPrice: 110, price: 105 })], short), undefined)
    assert.equal(cover([order({ side: 'buy', triggerPrice: 110, price: 121 })], short), undefined)
    assert.ok(cover([order({ side: 'buy', triggerPrice: 110, price: 111 })], short))
  })
  it('stops suppressing urgency when evidence expires, size changes, or price crosses the stop', () => {
    const protectedPosition = { ...p, protectionBeforeLiquidation: cover([order()]) }
    assert.ok(protectedBeforeLiquidation(protectedPosition, 999))
    assert.equal(protectedBeforeLiquidation(protectedPosition, 1000), false)
    assert.equal(protectedBeforeLiquidation({ ...protectedPosition, size: 2 }, 500), false)
    assert.equal(protectedBeforeLiquidation({ ...protectedPosition, markPrice: 89 }, 500), false)
  })
})
