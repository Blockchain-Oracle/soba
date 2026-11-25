import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { checkTicket } from './parse'

const raw = (over: Partial<NonNullable<Parameters<typeof checkTicket>[0]>>) => ({
  symbol: 'SOL',
  side: 'long' as const,
  leverage: 3,
  entryLow: 180,
  entryHigh: 184,
  stop: 175,
  targets: [195, 205],
  ...over,
})

describe('call ticket checks', () => {
  it('keeps a coherent long and cleans the symbol', () => {
    const read = checkTicket(raw({ symbol: '#solusdt' }))
    assert.ok(read.ok)
    assert.equal(read.ticket.symbol, 'SOL')
    assert.deepEqual(read.ticket.targets, [195, 205])
  })

  it('refuses a stop or target on the wrong side of the entry', () => {
    assert.equal(checkTicket(raw({ stop: 190 })).ok, false)
    assert.equal(checkTicket(raw({ targets: [170] })).ok, false)
    assert.equal(
      checkTicket(raw({ side: 'short' })).ok,
      false,
      'a short with a lower stop and higher targets',
    )
  })

  it('orders a short’s targets downward and accepts a market entry', () => {
    const read = checkTicket(
      raw({ side: 'short', entryLow: null, entryHigh: null, stop: 200, targets: [160, 170] }),
    )
    assert.ok(read.ok)
    assert.deepEqual(read.ticket.targets, [170, 160])
    assert.equal(read.ticket.entryLow, null)
  })

  it('fills a single entry into both ends and swaps a reversed range', () => {
    const single = checkTicket(raw({ entryLow: 182, entryHigh: null }))
    assert.ok(single.ok)
    assert.equal(single.ticket.entryHigh, 182)
    const swapped = checkTicket(raw({ entryLow: 184, entryHigh: 180 }))
    assert.ok(swapped.ok)
    assert.deepEqual([swapped.ticket.entryLow, swapped.ticket.entryHigh], [180, 184])
  })

  it('treats a missing ticket or silly leverage as unreadable', () => {
    assert.equal(checkTicket(null).ok, false)
    assert.equal(checkTicket(raw({ leverage: 1000 })).ok, false)
    assert.equal(checkTicket(raw({ symbol: '$$' })).ok, false)
  })
})
