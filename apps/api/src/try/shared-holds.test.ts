import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { TRY } from './house'
import { claimSharedCoin, releaseSharedCoins, sharedHouseLogin } from './shared-holds'

describe('shared Binance coin holds', () => {
  it('lets one visitor hold a coin and refuses it to another until they have been away', () => {
    assert.equal(claimSharedCoin('house-binance', 'BTC', 'alice', 1_000), null)
    assert.equal(claimSharedCoin('house-binance', 'btc', 'alice', 2_000), null)
    assert.equal(claimSharedCoin('house-binance', 'BTC', 'bob', 3_000)?.userId, 'alice')
    assert.equal(claimSharedCoin('house-binance', 'ETH', 'bob', 3_000), null)
    assert.equal(claimSharedCoin('house-binance', 'BTC', 'bob', 2_000 + TRY.idleMs), null)
  })

  it('frees a visitor’s coins when their demo ends', () => {
    assert.equal(claimSharedCoin('house-binance', 'SOL', 'carol', 1_000), null)
    releaseSharedCoins('carol')
    assert.equal(claimSharedCoin('house-binance', 'SOL', 'dan', 1_001), null)
  })

  it('applies only to rows lent from the shared house login', () => {
    assert.equal(sharedHouseLogin({ house: { user: TRY.houseUser, connection: 'c1', seenAt: 1 } }), 'c1')
    assert.equal(sharedHouseLogin({ house: { user: TRY.seatUser(1), connection: 'c2', seenAt: 1 } }), null)
    assert.equal(sharedHouseLogin({}), null)
  })
})
