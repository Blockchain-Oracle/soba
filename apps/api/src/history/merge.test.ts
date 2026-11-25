import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { gridFor, mergeSeries, onGrid, rangeChange, rebase, sumColumns } from './merge'

const MIN = 60_000
const HOUR = 60 * MIN

describe('history grid', () => {
  it('steps evenly and ends exactly at now', () => {
    const now = Date.UTC(2026, 10, 24, 12, 7)
    const t = gridFor('1d', now, null)
    assert.equal(t.at(-1), now)
    assert.equal(t[1]! - t[0]!, 5 * MIN)
    assert.ok(t[0]! >= now - 24 * HOUR)
    assert.equal(t.length, 289)
  })
  it('starts "all" at the oldest data instead of two years back', () => {
    const now = Date.UTC(2026, 10, 24)
    const t = gridFor('all', now, now - 10 * 24 * HOUR)
    assert.equal(t.length, 11)
  })
})

describe('reading a series on the grid', () => {
  const points: [number, number][] = [
    [100, 10],
    [200, 20],
  ]
  it('is empty before the first point, a straight line between, and held after the last', () => {
    assert.deepEqual(onGrid(points, [50, 100, 150, 200, 300]), [null, 10, 15, 20, 20])
  })
  it('merges sources in time order; a recorded point at the same time wins', () => {
    assert.deepEqual(
      mergeSeries(
        [
          [200, 2],
          [100, 1],
        ],
        [[200, 3]],
      ),
      [
        [100, 1],
        [200, 3],
      ],
    )
  })
})

describe('totals', () => {
  it('rebases PnL to start at zero where an app has data', () => {
    assert.deepEqual(rebase([null, 5, 7, 4]), [null, 0, 2, -1])
  })
  it('adds apps point by point, counting only those with data', () => {
    assert.deepEqual(
      sumColumns(
        [
          [null, 1, 2],
          [null, null, 10],
        ],
        3,
      ),
      [null, 1, 12],
    )
  })
  it('leaves a total value empty until every app has history, instead of jumping', () => {
    assert.deepEqual(
      sumColumns(
        [
          [5, 6, 7],
          [null, null, 10],
        ],
        3,
        { complete: true },
      ),
      [null, null, 17],
    )
  })
  it('measures the return on the money it was earned on, not deposits', () => {
    // $1,000 now, $100 of it earned during the range: +11.1% on $900.
    const change = rangeChange([900, 1000], [0, 100])
    assert.equal(change.usd, 100)
    assert.ok(Math.abs((change.pct ?? 0) - 100 / 900) < 1e-9)
  })
})
