import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { FrontendOpenOrdersResponse, TwapHistoryResponse } from '@nktkas/hyperliquid/api/info'
import { receiptFrom } from './open'
import { ordersFrom, twapIdOf, twapsFrom } from './orders'

const ctx = { connectionId: 'hl', mode: 'test' as const }

const row = (over: Partial<FrontendOpenOrdersResponse[number]>): FrontendOpenOrdersResponse[number] =>
  ({
    coin: 'BTC',
    side: 'A',
    limitPx: '57000',
    sz: '0.001',
    oid: 1,
    timestamp: 1,
    origSz: '0.001',
    triggerCondition: 'N/A',
    isTrigger: false,
    triggerPx: '0',
    children: [],
    isPositionTpsl: false,
    reduceOnly: false,
    orderType: 'Limit',
    tif: 'Gtc',
    cloid: null,
    ...over,
  }) as FrontendOpenOrdersResponse[number]

describe('hyperliquid: waiting orders', () => {
  it('sorts stops and targets from limits, and shows no price for market triggers', () => {
    const { stops, targets, orders } = ordersFrom(
      [
        row({ oid: 1, orderType: 'Limit', side: 'B', limitPx: '56000' }),
        row({ oid: 2, orderType: 'Stop Market', isTrigger: true, reduceOnly: true, triggerPx: '57000' }),
        row({
          oid: 3,
          orderType: 'Take Profit Market',
          isTrigger: true,
          reduceOnly: true,
          triggerPx: '61000',
        }),
      ],
      ctx,
    )
    assert.deepEqual(
      stops.map((s) => s.oid),
      [2],
    )
    assert.deepEqual(
      targets.map((t) => t.triggerPx),
      [61_000],
    )
    assert.deepEqual(
      orders.map((o) => [o.orderId, o.kind, o.side, o.price, o.triggerPrice]),
      [
        ['1', 'limit', 'buy', 56_000, null],
        ['2', 'stop', 'sell', null, 57_000],
        ['3', 'target', 'sell', null, 61_000],
      ],
    )
  })

  it('keeps only TWAPs still working, at their latest state', () => {
    const state = (executedSz: string) => ({
      coin: 'ETH',
      executedNtl: '0',
      executedSz,
      minutes: 30,
      randomize: false,
      reduceOnly: false,
      side: 'B' as const,
      sz: '1',
      timestamp: 5,
      user: '0x0',
    })
    const history = [
      { time: 1, state: state('0'), status: { status: 'activated' }, twapId: 7 },
      { time: 2, state: state('0.4'), status: { status: 'activated' }, twapId: 7 },
      { time: 3, state: state('1'), status: { status: 'finished' }, twapId: 8 },
    ] as unknown as TwapHistoryResponse
    const twaps = twapsFrom(history, ctx)
    assert.equal(twaps.length, 1)
    assert.equal(twaps[0]?.orderId, 'twap:7')
    assert.equal(twaps[0]?.filled, 0.4)
    assert.equal(twaps[0]?.size, 0.6)
    assert.equal(twapIdOf('twap:7'), 7)
    assert.equal(twapIdOf('123'), null)
  })
})

describe('hyperliquid: reading every leg of an order', () => {
  const base = {
    coin: 'BTC',
    kind: 'market' as const,
    isBuy: true,
    reduceOnly: false,
    size: '0.001',
    how: '5x cross',
    order: {
      symbol: 'BTC',
      side: 'long' as const,
      sizeUsd: 60,
      leverage: 5,
      stop: 57_000,
      takeProfit: 61_000,
    },
  }

  it('says the position opened and the target and stop are set', () => {
    const r = receiptFrom({
      ...base,
      legs: ['tp', 'sl'],
      statuses: [
        { filled: { totalSz: '0.001', avgPx: '58500', oid: 9 } },
        'waitingForTrigger',
        'waitingForTrigger',
      ],
    })
    assert.equal(r.ok, true)
    assert.match(r.detail ?? '', /target and stop set/)
    assert.equal(r.venueRef, '9')
  })

  it('still reports the fill when a protective leg was refused, naming the one missing', () => {
    const r = receiptFrom({
      ...base,
      legs: ['tp', 'sl'],
      statuses: [
        { filled: { totalSz: '0.001', avgPx: '58500', oid: 9 } },
        'waitingForTrigger',
        { error: 'Invalid TP/SL price' },
      ],
    })
    assert.equal(r.ok, true)
    assert.match(r.detail ?? '', /stop not set/)
  })

  it('refuses plainly when the entry itself fails', () => {
    const r = receiptFrom({
      ...base,
      legs: [],
      statuses: [{ error: 'Order could not immediately match against any resting orders.' }],
    })
    assert.equal(r.ok, false)
    assert.equal(r.headline, 'Not filled')
    assert.match(r.detail ?? '', /No one to trade with/)
  })

  it('words a resting limit as waiting', () => {
    const r = receiptFrom({
      ...base,
      kind: 'limit',
      legs: [],
      order: { ...base.order, price: 56_000, stop: null, takeProfit: null },
      statuses: [{ resting: { oid: 4 } }],
    })
    assert.equal(r.resting, true)
    assert.match(r.headline, /^Limit buy/)
    assert.equal(r.venueRef, '4')
  })
})
