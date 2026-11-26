import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lensSafe } from '@soba/glass-format'

describe('text the G2 font can draw', () => {
  it('spells Sōba, quotes, dashes and ellipses with characters the firmware has', () => {
    assert.equal(lensSafe('Can’t reach Sōba – try again…'), "Can't reach Soba - try again...")
    assert.equal(lensSafe('Swap 10 USD₮ → TON ≈ 3'), 'Swap 10 USDT → TON ~ 3')
  })
  it('keeps the glyphs the lens relies on', () => {
    const kept = 'ETH long 5x ▲2.1% · liq 18% ━━━━──── ▶ 62¢'
    assert.equal(lensSafe(kept), kept)
  })
})
