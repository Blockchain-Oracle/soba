import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getTextWidth, pxTruncate } from '@evenrealities/pretext'
import { lensMeasure } from './measure'

/** Real lens lines: the website must lay them out exactly as the glasses do. */
const LINES = [
  'Real · $5.28M · today +$12.4K',
  '▶ ETH short 25x · 4.8% from liquidation',
  'Tap: open · Double-tap: exit · Hold: menu',
  'Hyperliquid · …4f2a · $2,667,104.12',
  'Close 50% · 3,492 ETH · liq 4.8% → 21%',
  "Can't send: Binance futures has $0 free",
  'BTC 91,230 ▲0.4%   ETH 3,412 ▼1.2%',
  'Fed cuts in December? · YES 98¢ · +6¢',
  "WAVY Typography: AVAW, Ty, Yo, LT, 'quotes'",
  '× ≡ ½ ° ━━━━━━─── ▷ Skip this trade',
]

test('the website measures lens text like the glasses (pretext)', () => {
  for (const line of LINES) assert.equal(lensMeasure.width(line), getTextWidth(line), line)
})

test('the website cuts lens text where the glasses do', () => {
  for (const line of LINES) {
    for (const max of [80, 160, 240, 400]) {
      assert.equal(lensMeasure.truncate(line, max), pxTruncate(line, max), `${line} @ ${max}`)
    }
  }
})
