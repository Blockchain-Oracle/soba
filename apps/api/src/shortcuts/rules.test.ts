import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { describeShortcut, type Shortcut, type ShortcutRule, ShortcutRuleSchema } from '@soba/core'
import type { Fill, Position, PredictionPosition } from '../venues/types'
import {
  changeOver,
  checkFill,
  checkShortcuts,
  newShortcutMemory,
  type ShortcutWorld,
  samplePrice,
  warmPrices,
} from './rules'

/** Shortcuts (plan §R5.5): when a rule fires, and only then. */

const MIN = 60_000

const position = (over: Partial<Position> = {}): Position => ({
  connectionId: 'c1',
  venue: 'hyperliquid',
  mode: 'test',
  symbol: 'ETH',
  instrument: 'ETH',
  side: 'long',
  size: 2,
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
  canTrade: true,
  asOf: 0,
})

const rule = (
  r: Partial<ShortcutRule> & Pick<ShortcutRule, 'when' | 'do'>,
  over: Partial<Shortcut> = {},
): Shortcut => ({
  name: 'test',
  repeat: true,
  cooldownMin: 5,
  askOn: 'first',
  ...r,
  id: 's1',
  on: true,
  source: 'website',
  createdAt: 0,
  firedAt: null,
  ...over,
})

const world = (over: Partial<ShortcutWorld> & { now: number }): ShortcutWorld => ({
  positions: [],
  predictions: [],
  price: () => null,
  fundingHourly: () => null,
  apps: [],
  ...over,
})

describe('the rule model', () => {
  it('rests the starter warning while protected, then fires when coverage expires; custom rules stay literal', () => {
    const memory = newShortcutMemory()
    const defaultRule = rule({ when: { k: 'liq', below: 5 }, do: { k: 'notify' } }, { source: 'starter' })
    const p = position({
      liquidationDistancePct: 3,
      protectionBeforeLiquidation: { size: 2, triggerPrice: 2700, validUntil: 2000 },
    })
    const at = (now: number) => world({ now, positions: [p] })
    assert.equal(checkShortcuts(memory, [defaultRule], at(1000)).length, 0)
    assert.equal(checkShortcuts(memory, [defaultRule], at(2000)).length, 1)
    assert.equal(
      checkShortcuts(newShortcutMemory(), [{ ...defaultRule, source: 'website' }], at(1000)).length,
      1,
    )
    assert.equal(
      checkShortcuts(newShortcutMemory(), [{ ...defaultRule, do: { k: 'close', pct: 50 } }], at(1000)).length,
      1,
    )
  })
  it('only offers actions that make sense for the condition', () => {
    const ok = ShortcutRuleSchema.safeParse({
      name: 'Protect',
      when: { k: 'liq', below: 5 },
      do: { k: 'close', pct: 50 },
    })
    assert.ok(ok.success)
    // Near liquidation a position is losing: its entry is the wrong side of the price.
    const bad = ShortcutRuleSchema.safeParse({
      name: 'x',
      when: { k: 'liq', below: 5 },
      do: { k: 'stopToEntry' },
    })
    assert.equal(bad.success, false)
    assert.equal(
      describeShortcut({ when: { k: 'liq', below: 5, coin: 'eth' }, do: { k: 'close', pct: 50 } }),
      'When ETH liq under 5% → close 50%',
    )
    assert.equal(
      describeShortcut({ when: { k: 'odds', op: 'moves', cents: 10 }, do: { k: 'notify' } }),
      'When any bet moves 10¢ → notify me',
    )
  })
})

describe('when a shortcut fires', () => {
  it('fires on crossing the liquidation line, once, and again only after clearing it and the cooldown', () => {
    const memory = newShortcutMemory()
    const s = [rule({ when: { k: 'liq', below: 5 }, do: { k: 'close', pct: 50 } })]
    const at = (d: number, now: number) =>
      checkShortcuts(memory, s, world({ now, positions: [position({ liquidationDistancePct: d })] })).length
    assert.equal(at(8, 0), 0)
    assert.equal(at(4.6, 1_000), 1)
    assert.equal(at(4, 2_000), 0, 'still inside: no second proposal')
    assert.equal(at(6, 3_000), 0, 'back out, but not by the rearm margin')
    assert.equal(at(9, 4_000), 0, 'cleared')
    assert.equal(at(4.5, 5_000), 0, 'inside again, but within the cooldown')
    assert.equal(at(9, 6 * MIN), 0)
    assert.equal(at(4.5, 7 * MIN), 1, 'inside again after the cooldown')
  })

  it('respects scope: a rule on ETH shorts ignores ETH longs and BTC', () => {
    const memory = newShortcutMemory()
    const s = [
      rule({
        when: { k: 'roi', op: 'above', pct: 30, coin: 'ETH', side: 'short' },
        do: { k: 'stopToEntry' },
      }),
    ]
    const fired = checkShortcuts(
      memory,
      s,
      world({
        now: 0,
        positions: [
          position({ side: 'long', returnOnMargin: 0.5 }),
          position({ symbol: 'BTC', instrument: 'BTC', side: 'short', returnOnMargin: 0.5 }),
          position({ side: 'short', returnOnMargin: 0.31 }),
        ],
      }),
    )
    assert.equal(fired.length, 1)
    assert.equal(fired[0]!.target.k === 'position' && fired[0]!.target.position.side, 'short')
  })

  it('stays quiet after a restart when the rule fired within its cooldown, or once-only already fired', () => {
    const inside = [position({ liquidationDistancePct: 3 })]
    const recent = rule({ when: { k: 'liq', below: 5 }, do: { k: 'notify' } }, { firedAt: 9 * MIN })
    assert.equal(
      checkShortcuts(newShortcutMemory(), [recent], world({ now: 10 * MIN, positions: inside })).length,
      0,
    )
    const once = rule({ when: { k: 'liq', below: 5 }, do: { k: 'notify' }, repeat: false }, { firedAt: 0 })
    assert.equal(
      checkShortcuts(newShortcutMemory(), [once], world({ now: 600 * MIN, positions: inside })).length,
      0,
    )
    const old = rule({ when: { k: 'liq', below: 5 }, do: { k: 'notify' } }, { firedAt: 0 })
    assert.equal(
      checkShortcuts(newShortcutMemory(), [old], world({ now: 600 * MIN, positions: inside })).length,
      1,
    )
  })

  it('measures a move over its window, only once the window is covered', () => {
    const memory = newShortcutMemory()
    const s = [
      rule({ when: { k: 'move', pct: 3, minutes: 15, dir: 'either', coin: 'ETH' }, do: { k: 'notify' } }),
    ]
    let price = 3000
    const tick = (now: number) => {
      samplePrice(memory, 'ETH', price, now)
      return checkShortcuts(memory, s, world({ now, price: () => price })).length
    }
    assert.equal(tick(0), 0)
    price = 3200 // +6.7%, but only 5 minutes of history
    assert.equal(tick(5 * MIN), 0, 'the window is not covered yet')
    price = 3000
    assert.equal(tick(10 * MIN), 0)
    price = 3100 // +3.3% against 15 minutes ago
    assert.equal(tick(15 * MIN), 1)
  })

  it('odds "moves": settles a baseline, then fires on the size of the move', () => {
    const memory = newShortcutMemory()
    const s = [rule({ when: { k: 'odds', op: 'moves', cents: 10 }, do: { k: 'notify' } })]
    const at = (p: number, now: number) =>
      checkShortcuts(memory, s, world({ now, predictions: [bet(p)] })).length
    assert.equal(at(0.5, 0), 0)
    assert.equal(at(0.55, 40_000), 0, 'after the warm-up, a 5¢ move is under the line')
    assert.equal(at(0.62, 50_000), 1)
    assert.equal(at(0.7, 60_000), 0, 'measures from the new baseline, within the cooldown')
  })

  it('an order fill proposes once per coin, however many partial fills arrive', () => {
    const memory = newShortcutMemory()
    const s = [rule({ when: { k: 'filled', coin: 'ETH' }, do: { k: 'stop', pct: 5 } })]
    const fill = (market: string): Fill => ({
      connectionId: 'c1',
      orderId: 'o1',
      fillId: `${market}-${Math.random()}`,
      market,
      side: 'buy',
      size: 1,
      price: 3000,
      valueUsd: 3000,
      at: 0,
    })
    assert.equal(checkFill(memory, s, fill('BTC'), [], 0).length, 0)
    assert.equal(checkFill(memory, s, fill('ETH'), [position()], 0).length, 1)
    assert.equal(checkFill(memory, s, fill('ETH'), [position()], 1_000).length, 0)
  })
})

describe('a move rule after a restart', () => {
  const t = 1_800_000_000_000
  const minute = 60_000

  it('is blind until its window is watched, unless the candles fill it in', () => {
    const memory = newShortcutMemory()
    samplePrice(memory, 'SOL', 100, t - 20_000)
    samplePrice(memory, 'SOL', 96, t)
    assert.equal(changeOver(memory, 'SOL', 15, t), null)
    // The last 17 minutes of 1-minute closes, all at 100: the 4% drop now counts.
    const candles = Array.from({ length: 17 }, (_, i) => ({ at: t - (17 - i) * minute, price: 100 }))
    warmPrices(memory, 'sol', candles)
    const change = changeOver(memory, 'SOL', 15, t)
    assert.ok(change !== null && Math.abs(change + 4) < 1e-9, `change ${change}`)
  })

  it('never replaces what the engine sampled itself', () => {
    const memory = newShortcutMemory()
    samplePrice(memory, 'ETH', 2_000, t - 5 * minute)
    warmPrices(memory, 'ETH', [
      { at: t - 10 * minute, price: 1_900 },
      { at: t - 4 * minute, price: 9_999 },
    ])
    assert.deepEqual(
      memory.samples.get('ETH')?.map((x) => x.price),
      [1_900, 2_000],
    )
  })
})
