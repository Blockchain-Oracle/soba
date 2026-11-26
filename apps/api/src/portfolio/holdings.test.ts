import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  BETS_ASSET,
  type EarnProduct,
  type Holding,
  mergeHoldings,
  type PortfolioConnection,
  type VenueId,
} from '@soba/core'

const conn = (
  id: string,
  venue: VenueId,
  valueUsd: number | null,
  holdings: Holding[],
  bets: number[] = [],
): PortfolioConnection =>
  ({
    connectionId: id,
    venue,
    mode: 'live',
    accountRef: id,
    health: 'live',
    lastError: null,
    valueUsd,
    freeUsd: null,
    pnlUsd: 0,
    canTrade: false,
    capabilities: { can: [], off: null },
    positions: [],
    predictions: bets.map((valueUsd, i) => ({ tokenId: `${id}${i}`, valueUsd })),
    holdings,
    orders: [],
    asOf: 0,
  }) as unknown as PortfolioConnection

const apps = [
  // Hyperliquid: spot coins, and the rest of its total is the futures margin (USDC).
  conn('hl', 'hyperliquid', 1000, [
    { asset: 'USDC', amount: 200, valueUsd: 200 },
    { asset: 'HYPE', amount: 10, valueUsd: 300 },
  ]),
  conn('bn', 'binance', 400, [
    { asset: 'USDC', amount: 100, valueUsd: 100 },
    { asset: 'BTC', amount: 0.003, valueUsd: 300 },
  ]),
  conn('ton', 'gram', 50, [
    { asset: 'USD₮', amount: 20, valueUsd: 20, network: 'TON' },
    { asset: 'TON', amount: 10, valueUsd: 30, network: 'TON' },
  ]),
  conn('pm', 'polymarket', 40, [], [25, 15]),
]

describe('holdings merged by asset', () => {
  const merged = mergeHoldings(apps)
  const row = (asset: string) => merged.assets.find((a) => a.asset === asset)

  it('adds back up to every app’s own total', () => {
    assert.equal(merged.totalUsd, 1490)
    for (const app of apps) {
      const parts = merged.assets.flatMap((a) => a.parts).filter((p) => p.connectionId === app.connectionId)
      assert.equal(
        parts.reduce((sum, p) => sum + p.valueUsd, 0),
        app.valueUsd,
        app.connectionId,
      )
    }
  })

  it('merges one coin across apps, futures margin included', () => {
    assert.equal(row('USDC')?.valueUsd, 800)
    assert.equal(row('USDC')?.amount, null, 'margin has no coin amount')
    assert.equal(row('USDT')?.valueUsd, 20, 'TON’s USD₮ is USDT')
    assert.equal(row(BETS_ASSET)?.valueUsd, 40)
    assert.equal(merged.assets[0]?.asset, 'USDC', 'largest first')
  })

  it('splits by type and by app', () => {
    const type = (t: string) => merged.byType.find((b) => b.type === t)?.valueUsd
    assert.equal(type('futures'), 500)
    assert.equal(type('spot'), 900)
    assert.equal(type('wallet'), 50)
    assert.equal(type('bets'), 40)
    assert.deepEqual(
      merged.byApp.map((a) => a.connectionId),
      ['hl', 'bn', 'ton', 'pm'],
    )
  })

  it('counts an open futures loss against margin kept in spot USDC', () => {
    // Hyperliquid's unified account: the margin is the spot USDC, and the futures are $2k down.
    const unified = mergeHoldings([
      conn('hl', 'hyperliquid', 98_000, [{ asset: 'USDC', amount: 100_000, valueUsd: 100_000 }]),
    ])
    assert.deepEqual(unified.over, [])
    assert.equal(unified.assets[0]?.valueUsd, 98_000)
    assert.equal(unified.totalUsd, 98_000)
  })

  it('adds what sits in Earn on top, under its app and asset', () => {
    const staked = {
      id: 'hl:hype-stake',
      key: 'hype-stake',
      connectionId: 'hl',
      venue: 'hyperliquid',
      mode: 'live',
      kind: 'stake',
      name: 'HYPE staking',
      asset: 'HYPE',
      apy: 0.02,
      terms: '',
      available: 0,
      position: { amount: 10, valueUsd: 600 },
      signer: 'browser',
      can: [],
    } as const satisfies EarnProduct
    const withEarn = mergeHoldings(apps, [staked])
    assert.equal(withEarn.totalUsd, 2090)
    assert.equal(withEarn.assets.find((a) => a.asset === 'HYPE')?.valueUsd, 900)
    assert.equal(withEarn.byType.find((t) => t.type === 'earn')?.valueUsd, 600)
    assert.equal(withEarn.byApp.find((a) => a.connectionId === 'hl')?.valueUsd, 1600)
  })

  it('flags an app whose coins come to more than its total', () => {
    const odd = mergeHoldings([conn('by', 'bybit', 100, [{ asset: 'BTC', amount: 0.002, valueUsd: 130 }])])
    assert.deepEqual(odd.over, [{ connectionId: 'by', venue: 'bybit', byUsd: 30 }])
  })
})
