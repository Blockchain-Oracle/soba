import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { missedReason } from '../cards/calls'
import { outcomeFor } from './tracker'

const long = { side: 'long' as const, targets: [195, 205], stop: 175 }
const short = { side: 'short' as const, targets: [170, 160], stop: 190 }

describe('call outcomes', () => {
  it('scores a long: first target up, stop down, nothing in between', () => {
    assert.equal(outcomeFor(long, 196), 'tp1')
    assert.equal(outcomeFor(long, 174), 'stop')
    assert.equal(outcomeFor(long, 185), null)
  })

  it('scores a short the other way round', () => {
    assert.equal(outcomeFor(short, 169), 'tp1')
    assert.equal(outcomeFor(short, 191), 'stop')
    assert.equal(outcomeFor(short, 180), null)
  })

  it('works with only a stop or only a target', () => {
    assert.equal(outcomeFor({ ...long, targets: [] }, 300), null)
    assert.equal(outcomeFor({ ...long, stop: null }, 100), null)
  })

  it('offers no copy once the price is past the first target or stop, or the call is old', () => {
    const now = Date.now()
    const fresh = { ...long, postedAt: new Date(now - 60_000) }
    assert.equal(missedReason(fresh, 185, now), null)
    assert.match(missedReason(fresh, 196, now) ?? '', /first target/)
    assert.match(missedReason(fresh, 170, now) ?? '', /stop/)
    assert.match(
      missedReason({ ...fresh, postedAt: new Date(now - 3 * 86_400_000) }, 185, now) ?? '',
      /old call/,
    )
  })
})
