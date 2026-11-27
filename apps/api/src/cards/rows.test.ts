import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Position, PredictionPosition } from '@soba/core'
import { positionRow, predictionRow, shortQuestion } from './rows'

/** Home's ranking (Lens 2.0): what can hurt you first, then what lacks a stop, then the rest. */

function position(over: Partial<Position>): Position {
  return {
    connectionId: 'c1',
    venue: 'hyperliquid',
    mode: 'test',
    symbol: 'ETH',
    instrument: 'ETH',
    side: 'short',
    size: 6984,
    entryPrice: 2304,
    markPrice: 1690,
    unrealizedPnlUsd: 4_000_000,
    returnOnMargin: 6.76,
    leverage: 25,
    marginMode: 'cross',
    liquidationPrice: 1960,
    liquidationDistancePct: 16,
    stopPrice: 2100,
    takeProfitPrice: null,
    asOf: 0,
    ...over,
  }
}

function bet(over: Partial<PredictionPosition>): PredictionPosition {
  return {
    connectionId: 'p1',
    venue: 'polymarket',
    mode: 'live',
    tokenId: 't',
    conditionId: 'c',
    title: 'Will no Fed rate cuts happen in 2026?',
    slug: 's',
    outcome: 'YES',
    shares: 100,
    avgPrice: 0.81,
    price: 0.98,
    valueUsd: 98,
    costUsd: 81,
    pnlUsd: 17,
    pnlPct: 0.21,
    endsAt: null,
    redeemable: false,
    canTrade: true,
    asOf: 0,
    ...over,
  }
}

describe('Home rows', () => {
  it('says a liquidation inside the warning distance first, in words', () => {
    const r = positionRow(position({ liquidationDistancePct: 4.8 }))
    assert.deepEqual(
      { text: r.text, needs: r.needs, nearLiq: r.nearLiq },
      { text: 'ETH short 25x · 4.8% from liquidation', needs: true, nearLiq: true },
    )
    assert.ok(r.rank < positionRow(position({ stopPrice: null })).rank)
  })

  it('says its P/L and "no stop", and ranks it above the calm ones', () => {
    const bare = positionRow(position({ stopPrice: null, liquidationDistancePct: 40, returnOnMargin: -0.54 }))
    assert.equal(bare.text, 'ETH short 25x · +$4M · no stop')
    assert.ok(`▶ ${bare.text}`.length <= 40)
    assert.equal(bare.needs, true)
    assert.equal(bare.nearLiq, undefined)
    assert.ok(bare.rank < positionRow(position({ liquidationDistancePct: 40 })).rank)
    assert.equal(
      positionRow(position({ returnOnMargin: 0.025, liquidationDistancePct: 40 })).text,
      'ETH short 25x · +$4M · stop $2,100',
    )
  })

  it('puts a won bet and one ending soon ahead of the rest', () => {
    const now = 1_000_000
    const won = predictionRow(bet({ redeemable: true }), now)
    const soon = predictionRow(bet({ endsAt: now + 90 * 60_000 }), now)
    const later = predictionRow(bet({}), now)
    assert.equal(won.text, 'No Fed rate cuts in 2026? · won')
    assert.equal(soon.text, 'No Fed rate cuts in 2026? · YES 98¢')
    assert.equal(soon.needs, true)
    assert.ok(won.rank < soon.rank && soon.rank < later.rank)
  })

  it('shortens a question without losing what changes its meaning', () => {
    assert.equal(shortQuestion('Will no Fed rate cuts happen in 2026?'), 'No Fed rate cuts in 2026?')
    assert.equal(shortQuestion('Will BTC hit 100k by June 30?'), 'BTC hit 100k by June 30?')
    assert.equal(
      shortQuestion('Will there be no change in Fed interest rates after the June meeting?', 26),
      'No change in Fed interest…',
    )
  })
})
