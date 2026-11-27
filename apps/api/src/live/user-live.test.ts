import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'
import { pool } from '../db/client'
import { DEMO_USER_ID } from '../demo/constants'
import { UserLive } from './user-live'

/**
 * The public demo watches real accounts that aren't ours: its engine must
 * refuse every action, whatever id a client sends, before touching a venue.
 */
describe('demo engine', () => {
  after(() => pool.end())

  it('refuses every action before reaching a venue', async () => {
    const demo = new UserLive(DEMO_USER_ID)
    for (const actionId of ['close:any:BTC:short:50', 'pm:any:sell:all', '', 'device.unlink']) {
      const { result } = await demo.execute(actionId)
      assert.equal(result.ok, false)
      assert.equal(result.headline, 'Not sent')
      assert.match(result.detail ?? '', /read-only/)
    }
  })
})

describe('plain reasons', () => {
  it('turns venue errors into a cause and what happens next', async () => {
    const { plainReason } = await import('./reason')
    assert.equal(
      plainReason('Hyperliquid', 'HttpRequestError: Unknown HTTP request error: fetch failed'),
      'Can’t reach Hyperliquid right now. Sōba keeps trying.',
    )
    assert.equal(
      plainReason('Bybit', 'bybit {"retCode":10003,"retMsg":"API key is invalid."}'),
      'Bybit rejected the key. Reconnect it on its page.',
    )
    assert.equal(
      plainReason('OKX', 'HTTP 429 Too Many Requests'),
      'OKX is busy. Sōba slows down and retries.',
    )
    assert.equal(
      plainReason('Bybit', 'The key is missing. Reconnect Bybit'),
      'The key is missing. Reconnect Bybit',
    )
  })
})
