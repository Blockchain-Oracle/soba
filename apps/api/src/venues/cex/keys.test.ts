import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { binancePolicy, bybitPolicy, coinbasePolicy, okxPolicy } from './keys'

/** Every key a policy refuses must say what's wrong and how to fix it. */
const refused = (result: object) => 'problem' in result

describe('Binance keys', () => {
  const trading = { enableFutures: true, ipRestrict: true }
  it('allows futures, spot and moving money between the account’s own wallets', () => {
    assert.deepEqual(
      binancePolicy({ ...trading, enableSpotAndMarginTrading: true, permitsUniversalTransfer: true }),
      {
        spot: true,
        transfer: true,
      },
    )
    assert.deepEqual(binancePolicy(trading), { spot: false, transfer: false })
  })
  it('refuses anything that lets money leave or borrows', () => {
    assert.ok(refused(binancePolicy({ ...trading, enableWithdrawals: true })))
    assert.ok(refused(binancePolicy({ ...trading, enableInternalTransfer: true })))
    assert.ok(refused(binancePolicy({ ...trading, enableMargin: true })))
  })
  it('asks for futures, and for the IP lock Binance needs first', () => {
    const noLock = binancePolicy({ enableFutures: false, ipRestrict: false })
    assert.ok('fix' in noLock && noLock.fix.startsWith('Choose "Restrict access'))
  })
})

describe('Bybit keys', () => {
  const trading = { readOnly: 0, permissions: { ContractTrade: ['Order', 'Position'] } }
  it('allows contracts, spot, convert, earn and transfers between the same user’s accounts', () => {
    const result = bybitPolicy({
      ...trading,
      permissions: {
        ...trading.permissions,
        Spot: ['SpotTrade'],
        Exchange: ['ExchangeHistory'],
        Earn: ['Earn'],
        Wallet: ['AccountTransfer'],
      },
    })
    assert.deepEqual(result, { spot: true, transfer: true })
  })
  it('refuses withdrawals, sub-account transfers, P2P, Pay, Card and fiat conversion', () => {
    for (const extra of [
      { Wallet: ['Withdraw'] },
      { Wallet: ['AccountTransfer', 'SubMemberTransfer'] },
      { Wallet: ['SubMemberTransferList'] },
      { FiatP2P: ['FiatP2POrder'] },
      { FiatBitPay: ['FiatBitPayOrder'] },
      { BitCard: ['QueryCard'] },
      { FiatConvertBroker: ['FiatConvertBrokerOrder'] },
    ]) {
      assert.ok(
        refused(bybitPolicy({ ...trading, permissions: { ...trading.permissions, ...extra } })),
        JSON.stringify(extra),
      )
    }
  })
  it('refuses read-only keys and keys with no contract trading', () => {
    assert.ok(refused(bybitPolicy({ ...trading, readOnly: 1 })))
    assert.ok(refused(bybitPolicy({ readOnly: 0, permissions: { Spot: ['SpotTrade'] } })))
  })
})

describe('OKX keys', () => {
  it('allows trade, with or without transfers between the user’s own accounts', () => {
    assert.deepEqual(okxPolicy({ perm: 'read_only,trade', acctLv: '2' }), { transfer: false })
    assert.deepEqual(okxPolicy({ perm: 'read_only,trade,transfer', acctLv: '2' }), { transfer: true })
  })
  it('refuses withdrawals, loans, no trading and Spot mode accounts', () => {
    assert.ok(refused(okxPolicy({ perm: 'read_only,trade,withdraw', acctLv: '2' })))
    assert.ok(refused(okxPolicy({ perm: 'read_only,trade,loan', acctLv: '2' })))
    assert.ok(refused(okxPolicy({ perm: 'read_only', acctLv: '2' })))
    assert.ok(refused(okxPolicy({ perm: 'read_only,trade', acctLv: '1' })))
  })
})

describe('Coinbase keys', () => {
  it('allows view, and view with trade', () => {
    assert.deepEqual(coinbasePolicy({ can_view: true }), { trade: false })
    assert.deepEqual(coinbasePolicy({ can_view: true, can_trade: true }), { trade: true })
  })
  it('refuses transfer, which sends money on and off Coinbase', () => {
    assert.ok(refused(coinbasePolicy({ can_view: true, can_trade: true, can_transfer: true })))
    assert.ok(refused(coinbasePolicy({ can_view: false })))
  })
})
