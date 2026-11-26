import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Exchange, Market, Order } from 'ccxt'
import { entryRefusal } from '../../trade/orders'
import { triggerDirection } from './open'
import { orderKind, toVenueOrder } from './orders'

const base = {
  trigger: true,
  triggerPrice: null,
  stopLossPrice: null,
  takeProfitPrice: null,
  reduceOnly: false,
  side: 'sell' as const,
  hint: '',
}

describe('exchange order kinds', () => {
  it('counts remaining contracts, preserving zero and requiring explicit whole-position evidence', () => {
    const market = { symbol: 'BTC/USDT:USDT', base: 'BTC', swap: true, linear: true, contractSize: 0.01 }
    const exchange = { markets: { [market.symbol]: market } } as unknown as Exchange
    const read = (patch: Partial<Order>) =>
      toVenueOrder(
        {
          trigger: true,
          order: {
            id: 'stop',
            symbol: market.symbol,
            side: 'sell',
            type: 'stop_market',
            triggerPrice: 90,
            amount: 100,
            filled: 75,
            reduceOnly: true,
            info: {},
            ...patch,
          } as Order,
        },
        { connectionId: 'c1', venue: 'binance', mode: 'test', exchange, markOf: () => 100 },
      )!.order
    assert.equal(read({ remaining: 0 }).size, 0)
    assert.equal(read({ remaining: undefined }).size, 0.25)
    assert.equal(read({ remaining: undefined, filled: undefined }).size, 0)
    assert.equal(read({ amount: 0, remaining: 0 }).closesPosition, false)
    assert.equal(read({ amount: 0, remaining: 0, info: { closePosition: true } }).closesPosition, true)
  })
  it('a resting order without a trigger is a limit, even with a stop attached (Bybit)', () => {
    assert.equal(orderKind({ ...base, trigger: false, stopLossPrice: 90 }, 100), 'limit')
  })

  it('names from the exchange win: Bybit TakeProfit, Binance TAKE_PROFIT_MARKET, Bybit StopLoss', () => {
    assert.equal(orderKind({ ...base, triggerPrice: 120, hint: ' TakeProfit ' }, 100), 'target')
    assert.equal(orderKind({ ...base, triggerPrice: 120, hint: 'take_profit_market' }, 100), 'target')
    assert.equal(orderKind({ ...base, triggerPrice: 90, hint: ' StopLoss ' }, 100), 'stop')
  })

  it('OKX conditional orders say which by their sl or tp price', () => {
    assert.equal(orderKind({ ...base, takeProfitPrice: 120 }, 100), 'target')
    assert.equal(orderKind({ ...base, stopLossPrice: 90 }, 100), 'stop')
  })

  it('a plain reduce-only trigger is a stop when it closes at a loss, a target otherwise', () => {
    // Closing a long (sell): below the price loses, above it profits.
    assert.equal(orderKind({ ...base, reduceOnly: true, triggerPrice: 90 }, 100), 'stop')
    assert.equal(orderKind({ ...base, reduceOnly: true, triggerPrice: 110 }, 100), 'target')
    // Closing a short (buy): the reverse.
    assert.equal(orderKind({ ...base, side: 'buy', reduceOnly: true, triggerPrice: 110 }, 100), 'stop')
    assert.equal(orderKind({ ...base, side: 'buy', reduceOnly: true, triggerPrice: 90 }, 100), 'target')
  })

  it('a trigger that opens is a stop entry', () => {
    assert.equal(orderKind({ ...base, side: 'buy', triggerPrice: 110 }, 100), 'stop')
  })

  it('sizes OKX contracts in coins and keeps the market for the cancel', () => {
    const market = { symbol: 'BTC/USDT:USDT', base: 'BTC', swap: true, linear: true, contractSize: 0.01 }
    const exchange = { markets: { 'BTC/USDT:USDT': market as unknown as Market } } as unknown as Exchange
    const order = {
      id: '42',
      symbol: 'BTC/USDT:USDT',
      side: 'buy',
      type: 'limit',
      price: 60_000,
      amount: 5,
      remaining: 3,
      reduceOnly: false,
      timestamp: 7,
      info: {},
    } as unknown as Order
    const mapped = toVenueOrder(
      { order, trigger: false },
      { connectionId: 'c1', venue: 'okx', mode: 'test', exchange, markOf: () => 61_000 },
    )
    assert.ok(mapped)
    assert.equal(mapped.order.kind, 'limit')
    assert.equal(mapped.order.size, 0.03)
    assert.equal(mapped.order.price, 60_000)
    assert.equal(mapped.order.triggerPrice, null)
    assert.deepEqual(mapped.ref, { ccxtSymbol: 'BTC/USDT:USDT', trigger: false })
  })
})

describe('exchange entries', () => {
  it('a stop entry above the exchange price waits for a rise (Bybit triggerDirection)', () => {
    assert.equal(triggerDirection(110, 100), 'ascending')
    assert.equal(triggerDirection(90, 100), 'descending')
  })

  it('refuses what a venue can’t take, in plain words', () => {
    const order = { orderType: 'limit' as const, takeProfit: null, stop: null }
    assert.equal(entryRefusal('okx', order), null)
    assert.deepEqual(entryRefusal('binance', { ...order, orderType: 'twap' }), [
      'TWAPs run on Hyperliquid',
      'Binance takes market, limit and stop',
    ])
    assert.deepEqual(entryRefusal('bybit', { ...order, marginMode: 'isolated' }), [
      'Bybit sets margin for the whole account',
      'Pick cross here',
    ])
    // Reducing never picks a margin mode.
    assert.equal(entryRefusal('bybit', { ...order, marginMode: 'isolated', reduceOnly: true }), null)
    assert.deepEqual(entryRefusal('binance', { ...order, stop: 90 }), [
      'Binance adds the stop once it fills',
      'Place it, then set the stop',
    ])
    assert.equal(entryRefusal('binance', { ...order, orderType: 'market', stop: 90 }), null)
  })
})
