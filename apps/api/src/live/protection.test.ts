import assert from 'node:assert/strict'
import { it } from 'node:test'
import { protectedBeforeLiquidation } from '@soba/core'
import { afterStep } from '../trade/terms'
import type { AccountSnapshot, Position, VenueOrder } from '../venues/types'
import { withProtection } from './protection'

const p: Position = {
  connectionId: 'a',
  venue: 'bybit',
  mode: 'test',
  symbol: 'BTC',
  instrument: 'BTC/USDT:USDT',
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
const stop: VenueOrder = {
  ...p,
  orderId: 's1',
  side: 'sell',
  kind: 'stop',
  price: null,
  triggerPrice: 90,
  reduceOnly: true,
  placedAt: 100,
}
const snapshot: AccountSnapshot = {
  connectionId: 'a',
  venue: 'bybit',
  mode: 'test',
  accountValueUsd: 100,
  positions: [p],
  orders: [stop],
  asOf: 500,
  positionsAt: 100,
  ordersAt: 100,
  ordersValidUntil: 1000,
}

it('public price ticks do not renew private protection; a confirmed cancellation invalidates cached orders', () => {
  const covered = withProtection(snapshot, 0, 500).positions[0]!
  assert.ok(protectedBeforeLiquidation(covered, 500))
  assert.equal(
    protectedBeforeLiquidation(
      afterStep(covered, { kind: 'clearStop', instrument: p.instrument, side: p.side }),
      500,
    ),
    false,
  )
  assert.equal(
    withProtection({ ...snapshot, asOf: 900 }, 200, 900).positions[0]!.protectionBeforeLiquidation,
    undefined,
  )
  assert.equal(
    withProtection({ ...snapshot, asOf: 2000 }, 0, 2000).positions[0]!.protectionBeforeLiquidation,
    undefined,
  )
  assert.ok(
    withProtection({ ...snapshot, ordersAt: 300, positionsAt: 300 }, 200, 500).positions[0]!
      .protectionBeforeLiquidation,
  )
})

it('a verified native Full stop uses its own position evidence, including stale per-position observations', () => {
  const native = {
    ...snapshot,
    orders: [],
    ordersAt: 0,
    positions: [{ ...p, fullPositionStop: 90, positionReadAt: 100 }],
  }
  assert.ok(withProtection(native, 0, 500).positions[0]!.protectionBeforeLiquidation)
  assert.equal(
    withProtection({ ...native, positionsAt: 100000 }, 0, 100000).positions[0]!.protectionBeforeLiquidation,
    undefined,
  )
  assert.equal(
    withProtection({ ...native, positions: [{ ...p, fullPositionStop: undefined }] }, 0, 500).positions[0]!
      .protectionBeforeLiquidation,
    undefined,
  )
})

it('changing one stop leaves another position’s independent protection intact', () => {
  const other = { ...p, symbol: 'ETH', instrument: 'ETH/USDT:USDT' }
  const both = {
    ...snapshot,
    positions: [p, other],
    orders: [stop, { ...stop, orderId: 's2', symbol: 'ETH', instrument: other.instrument }],
  }
  const positions = withProtection(
    both,
    (position) => (position.instrument === p.instrument ? 200 : 0),
    500,
  ).positions
  assert.equal(positions[0]!.protectionBeforeLiquidation, undefined)
  assert.ok(positions[1]!.protectionBeforeLiquidation)
})
