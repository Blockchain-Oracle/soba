import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { binancePolicy, bybitPolicy, chooseDetected, coinbasePolicy, type KeyCheck, okxPolicy } from './keys'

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
    // Moving money between the user's own accounts, and margin, are theirs to allow.
    assert.ok(!refused(binancePolicy({ ...trading, enableInternalTransfer: true })))
    assert.ok(!refused(binancePolicy({ ...trading, enableMargin: true })))
    // A Demo key's money is fake: even withdrawals don't stop it.
    assert.ok(!refused(binancePolicy({ ...trading, enableWithdrawals: true }, 'test')))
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
  it('refuses a real key that can pay money out: withdrawals, P2P, Pay and the Card', () => {
    for (const extra of [
      { Wallet: ['Withdraw'] },
      { FiatP2P: ['FiatP2POrder'] },
      { FiatBitPay: ['FiatBitPayOrder'] },
      { BitCard: ['QueryCard'] },
    ]) {
      assert.ok(
        refused(bybitPolicy({ ...trading, permissions: { ...trading.permissions, ...extra } })),
        JSON.stringify(extra),
      )
    }
  })
  it('allows sub-account transfers and conversion; a Demo key only needs to trade', () => {
    for (const extra of [
      { Wallet: ['AccountTransfer', 'SubMemberTransfer'] },
      { Wallet: ['SubMemberTransferList'] },
      { FiatConvertBroker: ['FiatConvertBrokerOrder'] },
    ])
      assert.ok(!refused(bybitPolicy({ ...trading, permissions: { ...trading.permissions, ...extra } })))
    assert.ok(
      !refused(
        bybitPolicy({ ...trading, permissions: { ...trading.permissions, Wallet: ['Withdraw'] } }, 'test'),
      ),
    )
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
    assert.ok(!refused(okxPolicy({ perm: 'read_only,trade,loan', acctLv: '2' })))
    assert.ok(!refused(okxPolicy({ perm: 'read_only,trade,withdraw', acctLv: '2' }, 'test')))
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

describe('Real or Demo Trading, from the key itself', () => {
  const ok: KeyCheck = { ok: true, report: [], accountRef: 'UID 1', ipLocked: null, facts: {} }
  const unknown: KeyCheck = {
    ok: false,
    report: [],
    accountRef: '',
    ipLocked: null,
    facts: {},
    unknown: 'sure',
  }
  const maybe: KeyCheck = { ...unknown, problem: 'Binance refused this key', unknown: 'maybe' }
  const noFutures: KeyCheck = {
    ok: false,
    report: [],
    accountRef: '',
    ipLocked: null,
    facts: {},
    problem: 'No futures',
  }

  it('keeps the picked type when its host accepts the key', () => {
    assert.deepEqual(chooseDetected('test', ok, null), { check: ok, mode: 'test', switched: false })
  })
  it('files a key under the other type when only that host knows it', () => {
    assert.deepEqual(chooseDetected('live', unknown, ok), { check: ok, mode: 'test', switched: true })
    assert.deepEqual(chooseDetected('test', unknown, ok), { check: ok, mode: 'live', switched: true })
  })
  it('keeps a known key’s own reason instead of trying elsewhere', () => {
    assert.equal(chooseDetected('live', noFutures, ok).check, noFutures)
    assert.equal(chooseDetected('live', unknown, noFutures).mode, 'test')
  })
  it('prefers an IP or permission reason over "unknown" when no host accepts it', () => {
    assert.equal(chooseDetected('live', maybe, unknown).check, maybe)
    assert.equal(chooseDetected('live', unknown, maybe).mode, 'test')
    assert.equal(chooseDetected('live', unknown, unknown).check, unknown)
  })
})
