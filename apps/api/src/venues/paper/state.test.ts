import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { liquidationDistancePct } from '../types'
import {
  PAPER,
  type PaperPosition,
  type PaperState,
  paperClose,
  paperEquity,
  paperLiquidation,
  paperMargin,
  paperMark,
  paperOpen,
  paperTick,
  paperTrigger,
  readPaper,
  seedPaper,
} from './state'

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`)

const account = (positions: PaperPosition[], cash = 1_000): PaperState => ({
  v: 1,
  cash,
  positions: positions.map((p) => ({ ...p })),
  offsets: {},
  seq: 0,
})
// 10 ETH bought at $100 with $100 of margin (10×), and the same shorted.
const long: PaperPosition = {
  coin: 'ETH',
  side: 'long',
  size: 10,
  entry: 100,
  margin: 100,
  stop: null,
  target: null,
}
const short: PaperPosition = { ...long, side: 'short' }

describe('paper liquidation price', () => {
  it('is where what is left of the margin equals maintenance', () => {
    for (const p of [long, short]) {
      const liq = paperLiquidation(p)
      const left = p.margin + (liq - p.entry) * p.size * (p.side === 'long' ? 1 : -1)
      near(left, PAPER.maintenance * liq * p.size)
    }
    // Long 10×: a little under 10% down; short: a little under 10% up.
    near(paperLiquidation(long), 900 / (10 * 0.995))
    near(paperLiquidation(short), 1100 / (10 * 1.005))
  })

  it('moves away with more margin', () => {
    const state = account([long])
    const before = paperLiquidation(state.positions[0]!)
    assert.ok(paperMargin(state, 'ETH', 'long', 50))
    assert.ok(paperLiquidation(state.positions[0]!) < before)
    near(state.cash, 950)
    // Never past what the cash holds, nor below 20×'s margin.
    assert.equal(paperMargin(state, 'ETH', 'long', 5_000), false)
    assert.equal(paperMargin(state, 'ETH', 'long', -120), false)
  })
})

describe('paper closes', () => {
  it('a part returns its share of margin, plus P/L, less the fee', () => {
    const state = account([long])
    const fill = paperClose(state, 'ETH', 'long', 4, 110)!
    assert.equal(fill.effect, 'reduced')
    assert.equal(fill.side, 'sell')
    near(fill.closedPnlUsd!, 40)
    near(fill.feeUsd, 4 * 110 * PAPER.feeRate)
    near(state.cash, 1_000 + 40 + 40 - fill.feeUsd)
    assert.equal(state.positions[0]!.size, 6)
    near(state.positions[0]!.margin, 60)
  })

  it('all of it removes the position', () => {
    const state = account([short])
    const fill = paperClose(state, 'ETH', 'short', 10, 90)!
    assert.equal(fill.effect, 'closed')
    assert.equal(fill.side, 'buy')
    near(fill.closedPnlUsd!, 100)
    assert.equal(state.positions.length, 0)
    near(state.cash, 1_000 + 100 + 100 - fill.feeUsd)
  })
})

describe('paper opens', () => {
  it('holds margin and fee, and adding averages the entry', () => {
    const state = account([], 10_000)
    const first = paperOpen(state, 'SOL', 'long', 1_000, 5, 100)
    assert.ok('fill' in first)
    assert.equal(first.fill.effect, 'opened')
    near(state.cash, 10_000 - 200 - 1_000 * PAPER.feeRate)
    const second = paperOpen(state, 'SOL', 'long', 1_200, 5, 120)
    assert.ok('fill' in second && second.fill.effect === 'added')
    assert.equal(state.positions[0]!.size, 20)
    near(state.positions[0]!.entry, 110)
  })

  it('refuses the other side while one is open, and sizes past the cash', () => {
    const state = account([long], 50)
    assert.deepEqual(paperOpen(state, 'ETH', 'short', 100, 2, 100), { refused: 'Close your ETH long first' })
    assert.ok('refused' in paperOpen(state, 'BTC', 'long', 10_000, 2, 100))
  })
})

describe('paper ticks', () => {
  it('fires a stop the price crosses, at the stop, on its own id', () => {
    const state = account([long])
    const stop = paperTrigger(state, 'ETH', 'long', 'stop', 95)!
    assert.deepEqual(paperTick(state, { ETH: 96 }), [])
    const [event] = paperTick(state, { ETH: 94.5 })
    assert.equal(event?.kind, 'stop')
    assert.equal(event?.trigger?.id, stop.id)
    assert.equal(event?.fill.price, 95)
    near(event!.fill.closedPnlUsd!, -50)
    assert.equal(state.positions.length, 0)
  })

  it('fires a short’s target when the price falls to it', () => {
    const state = account([short])
    paperTrigger(state, 'ETH', 'short', 'target', 90)
    const [event] = paperTick(state, { ETH: 89 })
    assert.equal(event?.kind, 'target')
    near(event!.fill.closedPnlUsd!, 100)
  })

  it('liquidates at the liquidation price: the whole margin is lost', () => {
    const state = account([long])
    const liq = paperLiquidation(state.positions[0]!)
    // A stop below the liquidation price never gets the chance.
    paperTrigger(state, 'ETH', 'long', 'stop', liq - 1)
    const [event] = paperTick(state, { ETH: liq - 0.5 })
    assert.equal(event?.kind, 'liquidation')
    assert.equal(event?.fill.price, liq)
    near(event!.fill.closedPnlUsd!, -100)
    near(state.cash, 1_000 - event!.fill.feeUsd)
  })
})

describe('the sandbox account', () => {
  const mids = { BTC: 100_000, ETH: 3_000, SOL: 150 }
  const state = seedPaper(mids)
  const at = (coin: string) => state.positions.find((p) => p.coin === coin)!

  it('starts with $10,000 between cash and margin', () => {
    const margins = state.positions.reduce((sum, p) => sum + p.margin, 0)
    near(state.cash + margins, PAPER.startUsd, 1e-6)
    assert.ok(state.cash > 0)
  })

  it('has BTC a 4% drop from its alert, ETH short in profit, SOL calm', () => {
    const btc = at('BTC')
    const distance = liquidationDistancePct('long', mids.BTC, paperLiquidation(btc))!
    assert.ok(distance > 12 && distance < 14, `BTC is ${distance}% from liquidation`)
    // 4% lower, it's inside the 10% "Near liquidation" alert.
    const lower = liquidationDistancePct('long', mids.BTC * 0.96, paperLiquidation(btc))!
    assert.ok(lower < 10, `BTC is ${lower}% from liquidation after a 4% drop`)
    const eth = at('ETH')
    assert.equal(eth.side, 'short')
    assert.ok((eth.entry - mids.ETH) * eth.size > 0)
    assert.equal(eth.stop, null)
    assert.ok(liquidationDistancePct('long', mids.SOL, paperLiquidation(at('SOL')))! > 25)
  })

  it('prices through the visitor’s nudge', () => {
    const nudged = { ...state, offsets: { BTC: -0.03 } }
    near(paperMark(nudged, 'BTC', 100_000), 97_000)
    near(paperMark(nudged, 'ETH', 3_000), 3_000)
    const equity = paperEquity(nudged, { BTC: 97_000, ETH: 3_000, SOL: 150 })
    assert.ok(equity < paperEquity(state, mids))
  })

  it('reads back only a stored account of this shape', () => {
    assert.deepEqual(readPaper(JSON.parse(JSON.stringify(state))), state)
    assert.equal(readPaper(null), null)
    assert.equal(readPaper({ v: 2, cash: 1, positions: [] }), null)
  })
})
