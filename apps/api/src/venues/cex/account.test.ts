import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Exchange } from 'ccxt'
import { fetchStops } from './account'
import type { NativePosition } from './normalize'

const SYMBOL = 'BTC/USDT:USDT'

const position = (side: 'long' | 'short', extra: Partial<NativePosition> = {}): NativePosition => ({
  ccxtSymbol: SYMBOL,
  base: 'BTC',
  side,
  contracts: 1,
  contractSize: 1,
  entryPrice: 60_000,
  markPrice: 60_000,
  leverage: 5,
  marginMode: 'cross',
  liquidationPrice: 50_000,
  positionStop: null,
  positionTarget: null,
  hedged: false,
  ...extra,
})

/** An exchange whose open trigger orders are `orders`. */
const exchangeWith = (orders: Record<string, unknown>[]) =>
  ({ fetchOpenOrders: async () => orders }) as unknown as Exchange

describe('which open orders are a position’s stop and target', () => {
  it('records both legs of one OKX order (OCO), sharing the order', async () => {
    const stops = await fetchStops(
      exchangeWith([
        {
          id: 'oco1',
          side: 'sell',
          stopLossPrice: 57_000,
          takeProfitPrice: 66_000,
          info: { posSide: 'net' },
        },
      ]),
      'okx',
      [position('long')],
    )
    assert.deepEqual(
      stops.map((s) => [s.kind, s.triggerPrice, s.orderId]),
      [
        ['stop', 57_000, 'oco1'],
        ['target', 66_000, 'oco1'],
      ],
    )
  })

  it('ignores a trigger that opens or adds instead of closing', async () => {
    const stops = await fetchStops(
      exchangeWith([
        // Hedge mode: a buy-stop above the price on the LONG side adds to the long.
        { id: 'add', side: 'buy', triggerPrice: 62_000, info: { positionSide: 'LONG' } },
        // One-way, not reduce-only: it would open a short, not protect the long.
        { id: 'open', side: 'sell', triggerPrice: 58_000, info: {} },
        // The real stop: reduce-only sell below the price.
        { id: 'stop', side: 'sell', triggerPrice: 57_000, reduceOnly: true, info: {} },
      ]),
      'binance',
      [position('long')],
    )
    assert.deepEqual(
      stops.map((s) => [s.kind, s.orderId]),
      [['stop', 'stop']],
    )
  })

  it('reads Bybit’s position stop and target once, from the position', async () => {
    const stops = await fetchStops(
      exchangeWith([
        { id: 'tp', side: 'sell', takeProfitPrice: 66_000, info: { stopOrderType: 'TakeProfit' } },
        { id: 'sl', side: 'sell', stopLossPrice: 57_000, info: { stopOrderType: 'StopLoss' } },
      ]),
      'bybit',
      [position('long', { positionStop: 57_000, positionTarget: 66_000 })],
    )
    assert.deepEqual(
      stops.map((s) => [s.kind, s.triggerPrice, s.orderId]),
      [
        ['stop', 57_000, null],
        ['target', 66_000, null],
      ],
    )
  })
})
