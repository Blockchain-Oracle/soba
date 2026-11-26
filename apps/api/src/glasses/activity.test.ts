import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lensSafe } from '@soba/glass-format'
import { type ActivityLookups, activityPage, fitLine, type Row } from './activity'

/** The lens's Activity page (final spec, "Activity list and record"), built from its two reads. */

const look: ActivityLookups = {
  account: () => 'Hyperliquid',
  holding: (_c, coin) => (coin === 'NEAR' ? 'pos:c1:NEAR:short' : undefined),
}

let n = 0
function row(kind: string, at: number, over: Partial<Row> = {}): Row {
  n += 1
  return {
    id: `r${String(n).padStart(4, '0')}`,
    userId: 'u',
    connectionId: 'c1',
    venue: 'hyperliquid',
    mode: 'test',
    kind,
    status: 'done',
    summary: 'Closed 105 NEAR · at 3.01',
    detail: {},
    createdAt: new Date(at),
    ...over,
  } as Row
}

const fill = (at: number, coin = 'ETH') =>
  row('fill', at, {
    summary: `Bought 0.0018 ${coin}`,
    detail: { fill: { market: coin, side: 'buy', size: 0.0018, price: 1688.1, valueUsd: 3.04, at } },
  })

const close = (at: number) =>
  row('close', at, {
    detail: {
      action: { kind: 'close', instrument: 'NEAR', side: 'short', percent: 25 },
      outcome: { size: 105, price: 3.01, valueUsd: 316.05, pnlUsd: 41.2, pnlAfterFees: true },
    },
  })

describe('Activity page', () => {
  it('keeps the wearer’s own action between fill batches, and words each one for the lens', () => {
    const t = 1_000_000_000
    const page = activityPage(
      [close(t - 5_000)],
      [fill(t), fill(t - 1_000), fill(t - 9_000, 'SOL')],
      look,
      t,
      null,
    )
    assert.deepEqual(
      page.items.map((i) => i.row),
      ['2 ETH orders filled · $6.08', 'Closed 25% NEAR · $316', 'Bought 0.0018 SOL · $3.04'],
    )
    const trade = page.items[1]!
    // A short sentence with its money: what filled, at what price, and what it made after fees.
    assert.deepEqual(trade.lines, [
      'Closed 25% of NEAR short',
      '105 NEAR at $3.01 · $316',
      'P/L +$41.20 after fees · Hyperliquid',
    ])
    assert.equal(trade.cardId, 'pos:c1:NEAR:short')
    assert.equal(trade.mode, 'test')
    for (const item of page.items) for (const line of item.lines) assert.ok(line.length <= 40, line)
    assert.equal(page.more, false)
    assert.equal(page.cursor, undefined)
  })

  it('says a batch cut off by the page goes on ("160+"), and gives the cursor after the last row shown', () => {
    const t = 2_000_000_000
    const fills = Array.from({ length: 160 }, (_, i) => fill(t - i * 100))
    const page = activityPage([], fills, look, t, null)
    assert.equal(page.items[0]!.row, '160+ ETH orders filled · $486')
    assert.equal(page.items[0]!.count, 160)
    assert.equal(page.items[0]!.fills?.length, 40)
    assert.equal(page.more, true)
    const next = JSON.parse(page.cursor ?? '{}')
    assert.equal(next.e, null)
    assert.deepEqual(next.f, [fills[159]!.createdAt.getTime(), fills[159]!.id])
  })

  it('splits fills a quiet gap apart into separate batches', () => {
    const t = 3_000_000_000
    const page = activityPage(
      [],
      [fill(t), fill(t - 1_000), fill(t - 3_600_000), fill(t - 3_601_000)],
      look,
      t,
      null,
    )
    assert.deepEqual(
      page.items.map((i) => i.row),
      ['2 ETH orders filled · $6.08', '2 ETH orders filled · $6.08'],
    )
  })

  it('never ends the fill stream on a page that showed none of it', () => {
    const t = 4_000_000_000
    const events = Array.from({ length: 60 }, (_, i) => close(t - i * 1_000))
    const fills = Array.from({ length: 160 }, (_, i) => fill(t - 100_000 - i * 100))
    const first = activityPage(events, fills, look, t, null)
    assert.equal(first.items.length, 40)
    assert.ok(first.items.every((i) => i.kind !== 'fills'))
    const next = JSON.parse(first.cursor ?? '{}')
    assert.deepEqual(next.e, [events[39]!.createdAt.getTime(), events[39]!.id])
    assert.equal(next.f, undefined) // still from the newest fill, not "finished"
    // The next page: the 20 older events, then every fill, from the top.
    const second = activityPage(events.slice(40), fills, look, t, next)
    assert.equal(second.items.length, 21)
    assert.equal(second.items[20]!.row, '160+ ETH orders filled · $486')
    assert.deepEqual(JSON.parse(second.cursor ?? '{}').f, [fills[159]!.createdAt.getTime(), fills[159]!.id])
  })

  it('reads past a page of housekeeping instead of ending there', () => {
    const t = 5_000_000_000
    const quiet = Array.from({ length: 60 }, (_, i) => row('connect', t - i * 1_000))
    const page = activityPage(quiet, [], look, t, null)
    assert.equal(page.items.length, 0)
    assert.equal(page.more, true)
    assert.deepEqual(JSON.parse(page.cursor ?? '{}').e, [quiet[59]!.createdAt.getTime(), quiet[59]!.id])
  })

  it('names a stop that fired, with what it made or lost', () => {
    const t = 6_000_000_000
    const hit = row('fill', t, {
      summary: 'NEAR short stop hit at $3.04',
      detail: {
        fill: { market: 'NEAR', side: 'buy', size: 420, price: 3.04, valueUsd: 1276.8, at: t },
        trigger: 'stop',
        triggerPrice: 3.04,
        side: 'short',
        pnlUsd: -17.5,
      },
    })
    const [item] = activityPage([], [hit], look, t, null).items
    assert.equal(item!.row, 'Stop hit: NEAR short · P/L -$17.50')
    assert.deepEqual(item!.lines, [
      'NEAR short stop hit at $3.04',
      '420 NEAR closed · P/L -$17.50',
      'Hyperliquid',
    ])
  })

  it('names a liquidation as one, never as a plain fill', () => {
    const t = 6_500_000_000
    const liq = row('fill', t, {
      detail: {
        fill: { market: 'BTC', side: 'sell', size: 0.15669, price: 55_804, valueUsd: 8_744, at: t },
        trigger: 'liquidation',
        triggerPrice: 55_804,
        side: 'long',
        pnlUsd: -1_303.93,
      },
    })
    const [item] = activityPage([], [liq, fill(t - 1_000, 'SOL')], look, t, null).items
    assert.equal(item!.row, 'Liquidated: BTC long · P/L -$1,304')
    assert.equal(item!.head, 'Liquidated')
    assert.equal(item!.lines[0], 'BTC long liquidated at $55,804')
  })

  it('keeps a stop hit out of a batch, so the loss never hides among fills', () => {
    const t = 7_000_000_000
    const hit = row('fill', t, {
      detail: {
        fill: { market: 'NEAR', side: 'buy', size: 420, price: 3.04, valueUsd: 1276.8, at: t },
        trigger: 'stop',
        triggerPrice: 3.04,
        side: 'short',
        pnlUsd: -17.5,
      },
    })
    const rows = activityPage([], [hit, fill(t - 1_000, 'SOL')], look, t, null).items.map((i) => i.row)
    assert.deepEqual(rows, ['Stop hit: NEAR short · P/L -$17.50', 'Bought 0.0018 SOL · $3.04'])
  })

  it('says a part-filled close is partly filled, with its money', () => {
    const t = 8_000_000_000
    const partial = row('close', t, {
      status: 'partial',
      summary: 'Order partly filled',
      detail: {
        action: { kind: 'close', instrument: 'NEAR', side: 'short', percent: 25 },
        lines: ['80 of 105 NEAR at $3.01 · $241', 'P/L +$15.20 after fees', '340 NEAR left'],
      },
    })
    const [item] = activityPage([partial], [], look, t, null).items
    assert.equal(item!.row, 'Close 25% NEAR · partly filled')
    assert.deepEqual(item!.lines, [
      'Close 25% of NEAR short: partly filled',
      '80 of 105 NEAR at $3.01 · $241',
      'P/L +$15.20 after fees',
    ])
  })

  it("keeps a stop's money lines in its record", () => {
    const t = 9_000_000_000
    const stop = row('stop', t, {
      summary: 'NEAR short stop set at $3.04',
      detail: {
        action: { kind: 'stop', instrument: 'NEAR', side: 'short', distancePct: 2, price: 3.04 },
        lines: ['All 420 NEAR · ~$1,264 · Hyperliquid', 'If hit: est. P/L -$17'],
      },
    })
    const [item] = activityPage([stop], [], look, t, null).items
    assert.deepEqual(item!.lines, [
      'NEAR short stop set at $3.04',
      'All 420 NEAR · ~$1,264 · Hyperliquid',
      'If hit: est. P/L -$17',
    ])
  })

  it("keeps the account's tag when a long line has to give", () => {
    const tagged: ActivityLookups = { ...look, account: () => 'Hyperliquid · …4f2a9c' }
    const t = 10_000_000_000
    const [item] = activityPage([close(t)], [], tagged, t, null).items
    assert.equal(item!.lines[2], 'P/L +$41.20 after fees · …4f2a9c')
  })

  it("shows what a shortcut's run did, in its own Result words", () => {
    const t = 11_000_000_000
    const run = row('shortcut', t, {
      status: 'filled',
      summary: 'Trim NEAR: Close 25% · 105 NEAR',
      detail: {
        name: 'Trim NEAR',
        coin: 'NEAR',
        op: 'close 25%',
        result: ['Closed 25% of NEAR short', '105 NEAR at $3.01 · $316', 'P/L +$41.20 after fees'],
        valueUsd: 316.05,
      },
    })
    const [item] = activityPage([run], [], look, t, null).items
    assert.equal(item!.row, 'Trim NEAR: done · $316')
    assert.deepEqual(item!.lines, [
      'Closed 25% of NEAR short',
      '105 NEAR at $3.01 · $316',
      'P/L +$41.20 after fees',
    ])
  })

  it('fits lines as the lens spells them ("…" is three characters there)', () => {
    const line = `Closed 105 NEAR · Hyperliquid · …4f2a ok` // 40 here, 42 on the lens
    assert.equal(line.length, 40)
    assert.ok(lensSafe(fitLine(line)).length <= 40)
  })
})
