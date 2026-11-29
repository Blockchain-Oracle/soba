import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Position as CcxtPosition, Market } from 'ccxt'
import { fromCcxt, snapLeverage, toPosition } from './normalize'

const ctx = { connectionId: 'c1', venue: 'okx' as const, mode: 'test' as const, stops: [], asOf: 1 }

describe('exchange positions', () => {
  it('sizes OKX contracts in coins (1 contract = 0.01 BTC) and prices PnL from the live mark', () => {
    const native = fromCcxt(
      {
        symbol: 'BTC/USDT:USDT',
        side: 'long',
        contracts: 5,
        contractSize: 0.01,
        entryPrice: 60_000,
        markPrice: 60_000,
        leverage: 10,
        marginMode: 'cross',
        liquidationPrice: 54_000,
      } as CcxtPosition,
      { base: 'BTC', contractSize: 0.01 } as Market,
    )
    assert.ok(native)
    const p = toPosition(native, { ...ctx, mark: 61_200 })
    assert.equal(p.size, 0.05)
    assert.equal(p.symbol, 'BTC')
    assert.equal(p.unrealizedPnlUsd.toFixed(2), '60.00') // 1,200 × 0.05
    assert.equal(p.returnOnMargin.toFixed(2), '0.20') // 60 ÷ (3,000 ÷ 10)
    assert.equal(p.liquidationDistancePct?.toFixed(1), '11.8') // (61,200 − 54,000) ÷ 61,200
  })

  it('recovers leverage from notional ÷ initial margin when the exchange omits it', () => {
    const native = fromCcxt(
      {
        symbol: 'ETH/USDT:USDT',
        side: 'short',
        contracts: 2,
        contractSize: 1,
        entryPrice: 3_000,
        markPrice: 3_000,
        initialMargin: 1_200,
      } as CcxtPosition,
      { base: 'ETH', contractSize: 1 } as Market,
    )
    assert.equal(native?.leverage, 5)
  })

  it('snaps a recovered leverage off float noise (Binance Demo gave 4.9999999987x)', () => {
    const native = fromCcxt(
      {
        symbol: 'BTC/USDT:USDT',
        side: 'long',
        contracts: 0.0016,
        contractSize: 1,
        entryPrice: 59_868,
        markPrice: 59_891.3,
        initialMargin: 19.1652160046,
      } as CcxtPosition,
      { base: 'BTC', contractSize: 1 } as Market,
    )
    assert.equal(native?.leverage, 5)
    assert.equal(snapLeverage(2.5), 2.5)
    assert.equal(snapLeverage(12.3456), 12.35)
  })

  it('makes a short lose money when the price rises', () => {
    const native = fromCcxt(
      {
        symbol: 'SOL/USDT:USDT',
        side: 'short',
        contracts: 10,
        contractSize: 1,
        entryPrice: 100,
        leverage: 2,
      } as CcxtPosition,
      { base: 'SOL', contractSize: 1 } as Market,
    )
    assert.ok(native)
    assert.equal(toPosition(native, { ...ctx, mark: 110 }).unrealizedPnlUsd, -100)
  })

  it('ignores flat positions', () => {
    assert.equal(
      fromCcxt(
        { symbol: 'BTC/USDT:USDT', side: 'long', contracts: 0, entryPrice: 1 } as CcxtPosition,
        undefined,
      ),
      null,
    )
  })
})
