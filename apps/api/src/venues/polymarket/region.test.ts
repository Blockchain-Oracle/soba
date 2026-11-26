import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { env } from '../../env'
import { currentTradingAvailability, tradingAvailability } from './region'

test('unknown, blocked, expired evidence and missing configuration never authorize an order', async () => {
  const original = {
    key: env.POLYMARKET_BUILDER_API_KEY,
    secret: env.POLYMARKET_BUILDER_SECRET,
    passphrase: env.POLYMARKET_BUILDER_PASSPHRASE,
  }
  const fetch = globalThis.fetch
  try {
    env.POLYMARKET_BUILDER_API_KEY = 'fixture'
    env.POLYMARKET_BUILDER_SECRET = 'fixture'
    env.POLYMARKET_BUILDER_PASSPHRASE = 'fixture'
    mock.timers.enable({ apis: ['Date'], now: 100000000 })
    let response: unknown = null
    globalThis.fetch = async () =>
      response === null ? Promise.reject(new Error('offline')) : Response.json(response)
    assert.equal((await tradingAvailability()).state, 'unverified')
    assert.equal(currentTradingAvailability().allowed, false)
    response = { blocked: true, country: 'fixture' }
    mock.timers.tick(60001)
    assert.equal((await tradingAvailability()).state, 'region-blocked')
    response = { blocked: false }
    mock.timers.tick(3600001)
    assert.equal(currentTradingAvailability().allowed, false)
    assert.equal((await tradingAvailability()).allowed, true)
    response = null
    mock.timers.tick(3600001)
    assert.equal((await tradingAvailability()).state, 'unverified')
    env.POLYMARKET_BUILDER_API_KEY = undefined
    assert.equal((await tradingAvailability()).state, 'unconfigured')
  } finally {
    globalThis.fetch = fetch
    env.POLYMARKET_BUILDER_API_KEY = original.key
    env.POLYMARKET_BUILDER_SECRET = original.secret
    env.POLYMARKET_BUILDER_PASSPHRASE = original.passphrase
    mock.timers.reset()
  }
})
