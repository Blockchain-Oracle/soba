import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lensSafe } from '@soba/glass-format'
import type { Fill, VenueOrder } from '../venues/types'
import { closedMoney, fillWords, firedTrigger } from './user-live'

/** Fills and the money they're said with (round 3, and Codex's review of it). */

function fill(over: Partial<Fill> = {}): Fill {
  return {
    connectionId: 'c1',
    orderId: '42',
    fillId: 'h:1',
    market: 'NEAR',
    side: 'buy',
    size: 105,
    price: 3.01,
    valueUsd: 316.05,
    at: 0,
    effect: 'reduced',
    positionSide: 'short',
    closedPnlUsd: 20,
    feeUsd: 0.1,
    ...over,
  }
}

const order = (over: Partial<VenueOrder> = {}): VenueOrder => ({
  connectionId: 'c1',
  venue: 'hyperliquid',
  mode: 'test',
  orderId: '42',
  symbol: 'NEAR',
  instrument: 'NEAR',
  side: 'buy',
  kind: 'stop',
  price: null,
  triggerPrice: 3.04,
  size: 105,
  reduceOnly: true,
  placedAt: 0,
  ...over,
})

describe("a close's P/L", () => {
  const short = { entryPrice: 3.2, side: 'short' as const }
  it('is "after fees" only when the venue\'s fills cover the whole fill, each with its fee', () => {
    const whole = closedMoney([fill()], 105, 3.01, short)
    assert.deepEqual(whole, { pnl: 19.9, afterFees: true })
  })
  it('keeps the estimate while part of the fill is unreported, or a fee is missing', () => {
    const half = closedMoney([fill({ size: 50 })], 105, 3.01, short)
    assert.equal(half.afterFees, false)
    assert.ok(Math.abs(half.pnl - 19.95) < 1e-9) // (3.20 - 3.01) × 105
    assert.equal(closedMoney([fill({ feeUsd: undefined })], 105, 3.01, short).afterFees, false)
    assert.equal(closedMoney([], 105, 3.01, short).afterFees, false)
  })
})

describe('a stop or target that fired', () => {
  it('matches the account, order, market and closing direction, including exchange fills without effect', () => {
    for (const patch of [
      { connectionId: 'c2' },
      { orderId: '43' },
      { market: 'BTC' },
      { side: 'sell' as const },
    ])
      assert.equal(firedTrigger(fill(patch), order()), false)
    assert.ok(firedTrigger(fill({ effect: undefined, instrument: 'NEAR' }), order()))
    assert.equal(
      firedTrigger(fill({ instrument: 'NEAR/USDC:USDC' }), order({ instrument: 'NEAR/USDT:USDT' })),
      false,
    )
  })
  it('is a protective order the venue says closed something', () => {
    assert.ok(firedTrigger(fill(), order()))
    assert.ok(firedTrigger(fill({ effect: 'closed' }), order({ kind: 'target' })))
  })
  it('is never an opening stop order, nor a fill that opened a position', () => {
    assert.equal(firedTrigger(fill(), order({ reduceOnly: false })), false)
    assert.equal(firedTrigger(fill({ effect: 'opened' }), order()), false)
    assert.equal(firedTrigger(fill({ effect: undefined }), order()), false)
  })
})

describe('fill notices', () => {
  it('say the exact size, never a rounding', () => {
    assert.match(fillWords(fill({ size: 105.5, valueUsd: 317.56 }))[1], /^Bought 105\.5 NEAR/)
    assert.match(fillWords(fill({ size: 0.000001, effect: 'opened', valueUsd: 0.06 }))[1], /0\.000001 NEAR/)
  })
  it('fit the lens while keeping the dollars and the P/L', () => {
    const big = fill({
      market: 'FARTCOIN',
      size: 123456.789,
      valueUsd: 98765.43,
      closedPnlUsd: -12345.67,
      feeUsd: 12.34,
      positionSide: 'long',
      side: 'sell',
    })
    const [what, money] = fillWords(big)
    for (const line of [what, money]) assert.ok(lensSafe(line).length <= 40, line)
    assert.match(money, /\$98,765/)
    assert.match(money, /P\/L -\$12,358/)
  })
})
