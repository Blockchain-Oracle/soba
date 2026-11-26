import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { checkOpenTerms, openTerms } from '../cards/open'
import type { OpenOrder, Position } from '../venues/types'
import {
  afterStep,
  bulkTerms,
  checkBulkTerms,
  checkPositionTerms,
  checkProposalOrders,
  closeSize,
  positionTerms,
  sealTerms,
  showQty,
  stillReviewed,
  unsealTerms,
} from './terms'

/** The tap approves what the read-back showed, exactly (final spec, "Reviewed terms"). */

function position(over: Partial<Position> = {}): Position {
  return {
    connectionId: 'c1',
    venue: 'hyperliquid',
    mode: 'test',
    symbol: 'NEAR',
    instrument: 'NEAR',
    side: 'short',
    size: 420,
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

const close25 = { kind: 'close' as const, instrument: 'NEAR', side: 'short' as const, percent: 25 }
const stop2 = { kind: 'stop' as const, instrument: 'NEAR', side: 'short' as const, distancePct: 2 }

describe('reviewed terms', () => {
  it('runs a close with exactly the reviewed quantity, and refuses it once the position changed', () => {
    const terms = positionTerms(position(), close25)
    assert.deepEqual(checkPositionTerms(position(), close25, terms), { ...close25, size: 105 })
    assert.equal(checkPositionTerms(position({ size: 421 }), close25, terms), null)
  })

  it('keeps a stop at its reviewed price while the market moves, until it would fire at once', () => {
    const terms = positionTerms(position(), stop2) // 2.9 × 1.02 = 2.96
    const later = checkPositionTerms(position({ markPrice: 2.92 }), stop2, terms)
    assert.equal(later?.kind === 'stop' && later.price, 2.96)
    assert.equal(checkPositionTerms(position({ markPrice: 2.97 }), stop2, terms), null)
    // A stop set elsewhere in the meantime is a different approval.
    assert.equal(checkPositionTerms(position({ stopPrice: 3.1 }), stop2, terms), null)
  })

  it('runs a bulk action on the reviewed set only', () => {
    const a = position()
    const b = position({ symbol: 'BTC', instrument: 'BTC', size: 0.01, markPrice: 60_000 })
    const plan = [a, b].map((p) => ({ position: p, action: { ...stop2, instrument: p.instrument } }))
    const terms = bulkTerms(plan)
    assert.equal(checkBulkTerms(plan, terms)?.length, 2)
    assert.equal(checkBulkTerms(plan.slice(0, 1), terms), null)
    const grown = [{ ...plan[0]!, position: position({ size: 500 }) }, plan[1]!]
    assert.equal(checkBulkTerms(grown, terms), null)
  })
})

describe('venue precision', () => {
  it('shows and sends the same quantity, at the venue’s decimals, never rounded to zero', () => {
    const near = position({ size: 1559, sizeDecimals: 1 })
    assert.equal(closeSize(near, 25), 389.8)
    assert.equal(showQty(near, closeSize(near, 25)), '389.8')
    const btc = position({
      symbol: 'BTC',
      instrument: 'BTC',
      size: 0.00031,
      sizeDecimals: 5,
      markPrice: 60_000,
    })
    assert.equal(showQty(btc, closeSize(btc, 100)), '0.00031')
    assert.equal(closeSize(position({ size: 0.4, sizeDecimals: 0 }), 25), 0) // too small to split: not offered
  })
})

describe('shortcut proposals', () => {
  const at = position()
  const lookup = () => at
  const stop = (size: number, price = 2.96) =>
    ({
      kind: 'venue',
      connectionId: 'c1',
      action: { kind: 'stop', instrument: 'NEAR', side: 'short', distancePct: 2, price, size },
    }) as const
  const clear = (price: number) =>
    ({
      kind: 'venue',
      connectionId: 'c1',
      action: { kind: 'clearStop', instrument: 'NEAR', side: 'short', price },
    }) as const

  it('runs the reviewed orders when every step is the same', () => {
    const reviewed = [clear(3.1), stop(420)]
    assert.equal(checkProposalOrders(reviewed, [clear(3.1), stop(420, 2.97)], lookup), reviewed)
  })

  it('refuses a stop that would now protect a different quantity, or replace a different stop', () => {
    assert.equal(checkProposalOrders([stop(420)], [stop(9999)], lookup), null)
    assert.equal(checkProposalOrders([clear(3.1), stop(420)], [clear(3.2), stop(420)], lookup), null)
  })

  it('refuses a reviewed trigger the market has crossed', () => {
    assert.equal(checkProposalOrders([stop(420, 2.88)], [stop(420)], lookup), null)
  })
})

describe('sealed plans', () => {
  it('runs only a plan the server issued, for that action, while it is fresh', () => {
    const now = 5_000_000
    const sealed = sealTerms('c1|close|NEAR|short|25', '{"held":420}', now)
    assert.equal(unsealTerms('c1|close|NEAR|short|25', sealed, now + 1_000), '{"held":420}')
    // Another action, an edited plan, or one 15 minutes old: nothing runs.
    assert.equal(unsealTerms('c1|close|NEAR|short|100', sealed, now), null)
    assert.equal(unsealTerms('c1|close|NEAR|short|25', sealed.replace('420', '4200'), now), null)
    assert.equal(unsealTerms('c1|close|NEAR|short|25', sealed, now + 15 * 60_000 + 1), null)
    assert.equal(unsealTerms('c1|close|NEAR|short|25', undefined, now), null)
  })
})

describe('opens', () => {
  const order: OpenOrder = {
    symbol: 'ETH',
    side: 'long',
    sizeUsd: 500,
    leverage: 5,
    marginMode: 'cross',
    orderType: 'market',
    stop: 1_650,
    takeProfit: 1_780,
  }
  it('keeps the reviewed stop and target, and refuses terms that drop them', () => {
    assert.deepEqual(checkOpenTerms(order, openTerms(order), 1_700), order)
    const stripped = JSON.stringify({ usd: 500, lev: 5 })
    assert.equal(checkOpenTerms(order, stripped, 1_700), null)
    // The price already went past the stop: review again.
    assert.equal(checkOpenTerms(order, openTerms(order), 1_640), null)
  })
})

describe('bulk sets', () => {
  it('refuses terms that name one position twice in place of another', () => {
    const a = position()
    const b = position({ symbol: 'BTC', instrument: 'BTC', size: 0.01, markPrice: 60_000 })
    const plan = [a, b].map((p) => ({ position: p, action: { ...stop2, instrument: p.instrument } }))
    const twice = bulkTerms([plan[0]!, plan[0]!])
    assert.equal(checkBulkTerms(plan, twice), null)
  })
})

describe('multi-step plans', () => {
  it('checks each step on the position the steps before it leave', () => {
    const p = position({ stopPrice: 3.1 })
    // Replace a stop: remove the old one, then set the reviewed one.
    const clear = { kind: 'clearStop' as const, instrument: 'NEAR', side: 'short' as const, price: 3.1 }
    const stop = { ...stop2, price: 2.96, size: 420 }
    assert.ok(stillReviewed(p, clear))
    assert.ok(stillReviewed(afterStep(p, clear), stop))
    // Close half, then protect the rest: the stop's size is what the close leaves.
    const half = {
      kind: 'close' as const,
      instrument: 'NEAR',
      side: 'short' as const,
      percent: 50,
      size: 210,
    }
    const rest = { ...stop2, price: 2.96, size: 210 }
    assert.equal(stillReviewed(p, rest), false)
    assert.ok(stillReviewed(afterStep(p, half), rest))
  })
})
