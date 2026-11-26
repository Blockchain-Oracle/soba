import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ALERTS, type AlertSettings, DEFAULT_GLASSES_SETTINGS } from '@soba/core'
import type { Position, PredictionPosition } from '../venues/types'
import { checkPositions, checkPriceAlerts, directionFor, newMemory } from './rules'

const settings: AlertSettings = DEFAULT_GLASSES_SETTINGS.alerts
const MIN = 60_000

const position = (over: Partial<Position>): Position => ({
  connectionId: 'c1',
  venue: 'hyperliquid',
  mode: 'test',
  symbol: 'ETH',
  instrument: 'ETH',
  side: 'long',
  size: 1,
  entryPrice: 3000,
  markPrice: 3000,
  unrealizedPnlUsd: 0,
  returnOnMargin: 0,
  leverage: 5,
  marginMode: 'cross',
  liquidationPrice: 2500,
  liquidationDistancePct: 40,
  stopPrice: null,
  takeProfitPrice: null,
  asOf: 0,
  ...over,
})

const bet = (price: number): PredictionPosition => ({
  connectionId: 'c2',
  venue: 'polymarket',
  mode: 'live',
  tokenId: 't1',
  conditionId: 'x',
  title: 'Will it rain?',
  slug: 'rain',
  outcome: 'Yes',
  shares: 100,
  avgPrice: 0.5,
  price,
  valueUsd: price * 100,
  costUsd: 50,
  pnlUsd: price * 100 - 50,
  pnlPct: 0,
  endsAt: null,
  redeemable: false,
  canTrade: false,
  asOf: 0,
})

const liq = (memory: ReturnType<typeof newMemory>, distance: number, now: number) =>
  checkPositions(memory, [position({ liquidationDistancePct: distance })], [], settings, now)

describe('alert rules', () => {
  it('fires once when a position crosses into the liquidation line, then waits for it to clear', () => {
    const memory = newMemory()
    const line = settings.liquidation.withinPct
    assert.equal(liq(memory, line + 20, 0).length, 0)
    const fired = liq(memory, line - 1, MIN)
    assert.equal(fired.length, 1)
    assert.equal(fired[0]?.kind, 'liquidation')
    // Still inside, and bobbing just above the line: no repeats.
    assert.equal(liq(memory, line - 2, 2 * MIN).length, 0)
    assert.equal(liq(memory, line + ALERTS.liqRearmPct - 0.5, 3 * MIN).length, 0)
    assert.equal(liq(memory, line - 1, 4 * MIN).length, 0)
    // Clears the line by the margin, comes back after the cooldown: fires again.
    assert.equal(liq(memory, line + ALERTS.liqRearmPct + 1, 5 * MIN).length, 0)
    assert.equal(liq(memory, line - 1, MIN + ALERTS.cooldownMs).length, 1)
  })

  it('respects the cooldown even when the position clears and re-enters', () => {
    const memory = newMemory()
    const line = settings.liquidation.withinPct
    assert.equal(liq(memory, line - 1, 0).length, 1, 'already inside when first seen: fires')
    assert.equal(liq(memory, line + 10, MIN).length, 0)
    assert.equal(liq(memory, line - 1, 2 * MIN).length, 0, 'within the cooldown')
  })

  it('fires a big move against the last alert, not the start of the session', () => {
    const memory = newMemory()
    const step = settings.move.pct
    const at = (roe: number, now: number) =>
      checkPositions(memory, [position({ returnOnMargin: roe / 100 })], [], settings, now)
    assert.equal(at(0, 0).length, 0)
    assert.equal(at(step - 1, MIN).length, 0)
    const fired = at(step + 1, 2 * MIN)
    assert.equal(fired.length, 1)
    assert.equal(fired[0]?.kind === 'move' && Math.round(fired[0].change), step + 1)
    assert.equal(at(step + 2, 3 * MIN + ALERTS.cooldownMs).length, 0, 'measured from the new baseline')
  })

  it('fires when a bet’s odds move by the set number of cents', () => {
    const memory = newMemory()
    const cents = settings.odds.points
    assert.equal(checkPositions(memory, [], [bet(0.5)], settings, 0).length, 0)
    assert.equal(checkPositions(memory, [], [bet(0.5 + (cents - 1) / 100)], settings, MIN).length, 0)
    const fired = checkPositions(memory, [], [bet(0.5 + (cents + 1) / 100)], settings, 2 * MIN)
    assert.equal(fired[0]?.kind, 'odds')
  })

  it('lets a new bet’s price settle before measuring moves (REST price, then the live one)', () => {
    const memory = newMemory()
    assert.equal(checkPositions(memory, [], [bet(0.9)], settings, 0).length, 0)
    // The live price arrives a few seconds later, far from the REST one: not a move.
    assert.equal(checkPositions(memory, [], [bet(0.6)], settings, 5_000).length, 0)
    assert.equal(checkPositions(memory, [], [bet(0.6)], settings, ALERTS.warmupMs + 1).length, 0)
    // A real move after the warm-up does fire.
    const fired = checkPositions(memory, [], [bet(0.45)], settings, ALERTS.warmupMs + MIN)
    assert.equal(fired[0]?.kind, 'odds')
  })

  it('stays quiet for rules that are off', () => {
    const memory = newMemory()
    const off: AlertSettings = {
      ...settings,
      liquidation: { ...settings.liquidation, on: false },
      move: { ...settings.move, on: false },
    }
    checkPositions(memory, [position({})], [], off, 0)
    const fired = checkPositions(
      memory,
      [position({ liquidationDistancePct: 1, returnOnMargin: 5 })],
      [],
      off,
      MIN,
    )
    assert.equal(fired.length, 0)
  })

  it('puts the most urgent alert first', () => {
    const memory = newMemory()
    checkPositions(memory, [position({ instrument: 'BTC' })], [], settings, 0)
    const fired = checkPositions(
      memory,
      [position({ instrument: 'BTC', returnOnMargin: 1 }), position({ liquidationDistancePct: 2 })],
      [],
      settings,
      MIN,
    )
    assert.deepEqual(
      fired.map((t) => t.kind),
      ['liquidation', 'move'],
    )
  })

  it('fires one-time price alerts on the right side of the line, once', () => {
    const alert = (direction: 'above' | 'below', firedAt: number | null = null) => ({
      id: direction,
      direction,
      value: 100,
      firedAt,
    })
    assert.equal(checkPriceAlerts([{ itemId: 'i', alert: alert('above'), price: 99 }]).length, 0)
    assert.equal(checkPriceAlerts([{ itemId: 'i', alert: alert('above'), price: 100 }]).length, 1)
    assert.equal(checkPriceAlerts([{ itemId: 'i', alert: alert('below'), price: 99 }]).length, 1)
    assert.equal(checkPriceAlerts([{ itemId: 'i', alert: alert('above', 1), price: 120 }]).length, 0)
    assert.equal(checkPriceAlerts([{ itemId: 'i', alert: alert('above'), price: null }]).length, 0)
    assert.equal(directionFor(110, 100), 'above')
    assert.equal(directionFor(90, 100), 'below')
  })
})
