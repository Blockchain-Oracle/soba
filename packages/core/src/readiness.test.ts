import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { type MoneyView, readiness, readinessLines, usesLine } from './readiness'

const view = (over: Partial<MoneyView> = {}): MoneyView => ({
  app: 'Binance',
  world: 'Practice',
  readAt: 1,
  totalUsd: 10_000,
  free: { name: 'futures', usd: 0, coin: 'USDT' },
  elsewhere: [],
  canMove: false,
  inUseUsd: 0,
  minUsd: 5,
  ...over,
})

describe('money readiness', () => {
  it('Binance Demo: all on spot, moved at Binance (no API on the demo host)', () => {
    const r = readiness(view({ elsewhere: [{ name: 'spot', usd: 10_000, coin: 'USDT' }] }), 10)
    assert.equal(r.state, 'elsewhere')
    assert.deepEqual(readinessLines(r), ['$10,000 is on Binance spot, not futures', 'Move it on Binance'])
    assert.deepEqual(r.fix, { kind: 'at-app', from: 'spot', to: 'futures' })
  })

  it('Bybit Real: a deposit in Funding is moved in Sōba', () => {
    const r = readiness(
      view({
        app: 'Bybit',
        world: 'Real',
        totalUsd: 250,
        free: { name: 'trading', usd: 0, coin: 'USDT' },
        elsewhere: [{ name: 'Funding', usd: 250, coin: 'USDT' }],
        canMove: true,
      }),
    )
    assert.deepEqual(readinessLines(r), ['$250 is on Bybit Funding, not trading', 'Move $250 to trading'])
    assert.deepEqual(r.fix, { kind: 'move', from: 'Funding', to: 'trading', usd: 250, coin: 'USDT' })
  })

  it('ready, then more than is free offers the most that fits', () => {
    const ready = readiness(view({ free: { name: 'futures', usd: 48, coin: 'USDT' } }), 10)
    assert.equal(ready.state, 'ready')
    assert.equal(ready.copy, '')
    assert.equal(usesLine(10, ready.freeUsd), 'Uses $10.00 of $48.00 free')
    const over = readiness(view({ free: { name: 'futures', usd: 48, coin: 'USDT' } }), 100)
    assert.deepEqual(readinessLines(over), ['Up to $48.00 on Binance', 'Use $48.00'])
    assert.deepEqual(over.fix, { kind: 'size', usd: 48 })
  })

  it('under the smallest order, all in trades, empty, still reading', () => {
    assert.equal(
      readiness(view({ app: 'Hyperliquid', free: { name: 'perps', usd: 4, coin: 'USDC' }, minUsd: 10 })).copy,
      'Hyperliquid needs at least $10.00 an order',
    )
    assert.equal(readiness(view({ totalUsd: 900, inUseUsd: 900 })).copy, 'All $900 is in open trades')
    assert.deepEqual(readinessLines(readiness(view({ app: 'Bybit', totalUsd: 0 }))), [
      'No money on Bybit Practice yet',
      'Add money',
    ])
    assert.equal(readiness(view({ readAt: null })).state, 'checking')
    assert.equal(readiness(view({ unreadable: true })).state, 'unreadable')
  })

  it('a wallet needs its fee coin as well as the coin it sends', () => {
    const r = readiness(
      view({
        app: 'Gram',
        world: 'Real',
        free: { name: 'wallet', usd: 120, coin: 'USDT' },
        fees: { coin: 'TON', have: 0, need: 0.05 },
      }),
      20,
    )
    assert.deepEqual(readinessLines(r), ['No TON for fees', 'Add TON'])
  })
})
