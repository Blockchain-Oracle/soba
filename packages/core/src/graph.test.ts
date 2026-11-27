import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ACTIONS,
  availability,
  condition,
  fixHref,
  LOGIN_ALLOWS,
  type Login,
  PROVIDER,
  SURFACE,
  SURFACE_GAPS,
  type Surface,
} from './graph'
import { VENUE_IDS } from './venues'

const ready: Login = { state: 'trading', connectionId: 'bybit-practice', allows: [...ACTIONS], warnings: [] }
const surfaces: Surface[] = ['web', 'lens', 'voice', 'telegram', 'companion']
test('paused Bybit keeps the same account, world, reason and fix across five surfaces', () => {
  for (const surface of surfaces) {
    const result = availability('bybit', 'practice', 'open', { ...ready, state: 'paused' }, surface)
    assert.equal(result.allowed, false)
    assert.equal(result.condition?.copy, 'Trading is paused on Bybit')
    assert.equal(result.condition?.fixCopy, 'Resume')
    assert.equal(result.condition?.connectionId, 'bybit-practice')
    assert.equal(fixHref(result.condition!), '/app/bybit?tab=settings&world=test')
  }
})
test('provider limits precede login, which precedes surface gaps', () => {
  assert.equal(
    availability('polymarket', 'practice', 'claim', { ...ready, state: 'none' }, 'lens').condition?.id,
    'practice-none',
  )
  assert.equal(
    availability('polymarket', 'real', 'claim', { ...ready, state: 'paused' }, 'lens').condition?.id,
    'paused',
  )
  assert.equal(availability('polymarket', 'real', 'claim', ready, 'lens').condition?.id, 'claim-needs-wallet')
  assert.equal(availability('polymarket', 'real', 'claim', ready, 'web').allowed, true)
})
test('provider facts keep spot, perps, margin and Practice distinct', () => {
  assert.equal(availability('coinbase', 'real', 'swap', ready, 'lens').allowed, true)
  assert.equal(availability('coinbase', 'real', 'open', ready, 'web').allowed, false)
  assert.equal(availability('coinbase', 'practice', 'read', ready, 'web').condition?.id, 'practice-none')
  assert.equal(PROVIDER.bybit.entry.isolated, false)
  assert.deepEqual(PROVIDER.binance.entry.protects, ['market'])
  // OKX and Bybit move Funding → trading on Real; their Demo accounts have no Funding wallet.
  assert.equal(availability('okx', 'real', 'move', ready, 'web').allowed, true)
  assert.equal(availability('okx', 'practice', 'move', ready, 'web').allowed, false)
  // "Deposit" in their Practice is the app's own practice top-up; Binance Demo has none by API.
  assert.equal(availability('bybit', 'practice', 'deposit', ready, 'lens').allowed, true)
  assert.equal(availability('binance', 'practice', 'deposit', ready, 'lens').allowed, false)
  assert.equal(
    availability('hyperliquid', 'real', 'swap', { ...ready, allows: ['open'] }, 'lens').condition?.id,
    'permission-missing',
  )
})
test('all product conditions fit the lens and provide a fix or explicit reason', () => {
  const ids = [
    'practice-none',
    'practice-action',
    'provider-action',
    ...Object.keys(LOGIN_ALLOWS).filter((s) => s !== 'trading'),
    'permission-missing',
    'claim-needs-wallet',
    'connect-on-web',
    'copy-on-lens',
    'action-on-web',
    'order-type',
    'account-margin',
    'entry-protection',
  ]
  for (const app of VENUE_IDS)
    for (const id of ids) {
      const c = condition(id, app, 'practice')
      assert.ok(c.copy.length > 0 && c.copy.length <= 40, `${id}/${app}: ${c.copy}`)
      assert.doesNotMatch(c.copy, /Mainnet|Testnet|\bLIVE\b|\bTEST\b/)
      assert.ok((c.fix && c.fixCopy) || c.noFix)
    }
})
test('surface asymmetries are explicit; exact Telegram proposal confirmation is distinct from initiation', () => {
  for (const surface of surfaces)
    for (const action of ACTIONS)
      assert.equal(SURFACE[surface].includes(action), !(action in SURFACE_GAPS[surface]))
  assert.deepEqual(Object.keys(SURFACE_GAPS.web), ['copy-call'])
  assert.deepEqual(SURFACE_GAPS.lens, { claim: 'claim-needs-wallet', connect: 'connect-on-web' })
  assert.deepEqual(SURFACE_GAPS.voice, SURFACE_GAPS.lens)
  assert.deepEqual(SURFACE_GAPS.companion, SURFACE_GAPS.telegram)
  assert.equal(Object.keys(SURFACE_GAPS.telegram).length, 17)
  assert.equal(availability('bybit', 'practice', 'close', ready, 'telegram').condition?.id, 'action-on-web')
  assert.equal(availability('bybit', 'practice', 'close', ready, 'telegram', 'confirm').allowed, true)
  assert.equal(
    availability('bybit', 'practice', 'close', { ...ready, state: 'paused' }, 'telegram', 'confirm').condition
      ?.id,
    'paused',
  )
})

test('a one-balance account says why it has no Move, on every surface', () => {
  const one: Login = {
    ...ready,
    connectionId: 'hl',
    allows: ACTIONS.filter((a) => a !== 'move'),
    oneBalance: true,
  }
  for (const surface of surfaces) {
    const result = availability('hyperliquid', 'practice', 'move', one, surface)
    assert.equal(result.allowed, false)
    assert.equal(result.condition?.id, 'one-balance')
    assert.equal(result.condition?.copy, 'Spot and perps share one balance here')
  }
})
