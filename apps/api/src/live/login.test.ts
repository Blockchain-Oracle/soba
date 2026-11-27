import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ConnectionRow } from '../connections/repo'
import { geographicRefusal, loginOf } from './login'

const now = Date.UTC(2026, 10, 26)
const row = (meta: Record<string, unknown> = {}, over: Partial<ConnectionRow> = {}): ConnectionRow => ({
  id: 'account',
  userId: 'owner',
  venue: 'hyperliquid',
  mode: 'test',
  status: 'active',
  accountRef: '0xowner',
  secretId: 'key',
  label: null,
  meta,
  lastError: null,
  createdAt: new Date(now),
  updatedAt: new Date(now),
  ...over,
})
test('login precedence preserves the first actionable cause', () => {
  const c = row({
    tradingPaused: true,
    validUntil: now - 1,
    agentAddress: '0xA',
    agentCheck: { address: '0xa', present: false },
  })
  assert.equal(loginOf(null).state, 'none')
  assert.equal(loginOf(c, null, { now, demo: true, broken: 'bad', regionBlocked: true }).state, 'demo')
  assert.equal(loginOf(c, null, { now, broken: 'bad', regionBlocked: true }).state, 'broken')
  assert.equal(loginOf(c, null, { now, regionBlocked: true }).state, 'region-blocked')
  assert.equal(loginOf(c, null, { now }).state, 'paused')
  c.meta.tradingPaused = false
  assert.equal(loginOf(c, null, { now }).state, 'approval-expired')
  c.meta.validUntil = now + 1
  assert.equal(loginOf(c, null, { now }).state, 'agent-removed')
  c.meta.agentAddress = '0xreplacement'
  assert.equal(loginOf(c, null, { now }).state, 'trading')
})
test('recovery, secretless paper and wallet authorization use actual evidence', () => {
  assert.equal(loginOf(row({}, { status: 'error' }), null, { broken: null }).state, 'trading')
  assert.equal(loginOf(row({ paper: null }, { secretId: null })).state, 'trading')
  assert.equal(loginOf(row({}, { secretId: null })).state, 'read-only')
  const wallet = row({}, { venue: 'gram', secretId: null })
  assert.equal(loginOf(wallet).state, 'read-only')
  assert.ok(loginOf(wallet, null, { walletReady: true }).allows.includes('send'))
  assert.equal(loginOf(wallet, null, { walletReady: true }).allows.includes('swap'), false)
})
test('approval and API key warnings never invent dates or count database writes as authenticated use', () => {
  assert.deepEqual(loginOf(row({ validUntil: now + 7 * 86400000 + 1 }), null, { now }).warnings, [])
  assert.deepEqual(loginOf(row({ validUntil: now + 7 * 86400000 }), null, { now }).warnings, [
    'Approval ends within 7 days',
  ])
  const bybit = loginOf(row({ ipLocked: false }, { venue: 'bybit', mode: 'live' }), null, { now })
  assert.match(bybit.warnings.join(), /90 days/)
  assert.doesNotMatch(bybit.warnings.join(), /2026/)
  const okx = row({ ipLocked: false }, { venue: 'okx', mode: 'live' })
  assert.match(loginOf(okx, null, { now }).warnings.join(), /14 idle days/)
  okx.meta.lastPrivateUseAt = now
  assert.deepEqual(loginOf(okx, null, { now }).warnings, [])
  okx.meta.lastPrivateUseAt = 0
  okx.mode = 'test'
  assert.deepEqual(loginOf(okx, null, { now }).warnings, [])
})

test('only explicit geographic refusals select a region block', () => {
  assert.equal(geographicRefusal('Access from your country is restricted'), true)
  assert.equal(geographicRefusal('HTTP 403 access too frequent'), false)
  assert.equal(geographicRefusal('API key is invalid'), false)
})

test('a confirmed private recovery overrides a saved geographic block; a price tick supplies no such evidence', () => {
  const c = row({ regionBlocked: true }, { venue: 'bybit', status: 'error' })
  assert.equal(loginOf(c).state, 'region-blocked')
  assert.equal(loginOf(c, null, { broken: null }).state, 'region-blocked')
  assert.equal(loginOf(c, null, { broken: null, regionBlocked: false }).state, 'trading')
})

test('a one-balance Hyperliquid account has nothing to move between spot and perps', () => {
  const login = loginOf(row(), null, { now, oneBalance: true })
  assert.equal(login.state, 'trading')
  assert.equal(login.allows.includes('move'), false)
  assert.equal(login.oneBalance, true)
  assert.equal(loginOf(row(), null, { now }).allows.includes('move'), true)
})
