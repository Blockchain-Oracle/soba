// biome-ignore-all lint/complexity/useLiteralKeys: Bracket access exercises private engine state without weakening production visibility.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import type { EarnProduct, Mode } from '@soba/core'
import type { ConnectionRow } from '../connections/repo'
import type { Fill } from '../venues/types'
import { UserLive } from './user-live'

const connection = (id: string, mode: Mode): ConnectionRow =>
  ({
    id,
    mode,
    userId: 'groundwork',
    venue: 'hyperliquid',
    status: 'active',
    accountRef: id,
    label: null,
    secretId: null,
    meta: {},
    lastError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as ConnectionRow
const product = (id: string, mode: Mode): EarnProduct => ({
  id,
  key: 'hlp',
  connectionId: id,
  venue: 'hyperliquid',
  mode,
  kind: 'vault',
  name: id,
  asset: 'USDC',
  apy: null,
  terms: 'Anytime',
  available: 0,
  position: { amount: 1234, valueUsd: 1234 },
  signer: 'key',
  can: [],
})
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
function reader(live: UserLive, id: string, mode: Mode, earn: () => Promise<EarnProduct[]>) {
  live['watches'].set(id, { conn: connection(id, mode), watch: { stop() {}, refresh: async () => {}, earn } })
}

it('Earn never reads the opposite world or lets old results finish a newer pending read', async () => {
  const live = new UserLive('groundwork')
  const a = deferred<EarnProduct[]>()
  const b = deferred<EarnProduct[]>()
  let bCalls = 0
  reader(live, 'a', 'live', () => a.promise)
  reader(live, 'b', 'test', () => {
    bCalls++
    return b.promise
  })
  assert.deepEqual(live['earnForLens'](), [])
  await setImmediate()
  assert.equal(bCalls, 0)
  live['mode'] = 'test'
  live['resetEarn']()
  assert.deepEqual(live['earnForLens'](), [])
  await setImmediate()
  a.resolve([product('a', 'live')])
  await setImmediate()
  assert.deepEqual(live['earnForLens'](), [])
  assert.equal(bCalls, 1)
  assert.equal(live['earnView'].reading, true)
  b.resolve([product('b', 'test')])
  await setImmediate()
  assert.deepEqual(
    live['earnForLens']().map((p) => p.id),
    ['b'],
  )
  assert.deepEqual(await live.earnProducts('live'), [])
})

it('a Real → Practice → Real round trip and stopping the engine both invalidate pending Earn responses', async () => {
  const live = new UserLive('groundwork')
  const old = deferred<EarnProduct[]>()
  reader(live, 'a', 'live', () => old.promise)
  live['earnForLens']()
  await setImmediate()
  live['mode'] = 'test'
  live['resetEarn']()
  live['mode'] = 'live'
  live['resetEarn']()
  reader(live, 'a', 'live', async () => [product('fresh', 'live')])
  live['earnForLens']()
  await setImmediate()
  old.resolve([product('old', 'live')])
  await setImmediate()
  assert.deepEqual(
    live['earnForLens']().map((p) => p.id),
    ['fresh'],
  )
  live['stopAll']()
  assert.deepEqual(live['earnView'].products, [])
  assert.equal(live['earnCache'].size, 0)
})

it('Earn waits for connection startup, then rejects results invalidated by changed login credentials', async () => {
  const live = new UserLive('groundwork')
  const sync = deferred<void>()
  const result = deferred<EarnProduct[]>()
  live['syncing'] = sync.promise
  const request = live.earnProducts('live')
  reader(live, 'a', 'live', () => result.promise)
  sync.resolve()
  await setImmediate()
  live['resetEarn']()
  result.resolve([product('old-key', 'live')])
  assert.deepEqual(await request, [])
})

it('Stop hit and Liquidated are dispatched with fills off; target notices remain optional', async () => {
  const live = new UserLive('groundwork')
  live['prefs'].settings.alerts.fills.on = false
  live['log'] = async () => 'local-activity'
  const notices: string[] = []
  live['notify'] = (text) => {
    notices.push(text.title)
  }
  const fill: Fill = {
    connectionId: 'a',
    fillId: 'f',
    orderId: 'same',
    market: 'BTC',
    side: 'sell',
    size: 1,
    price: 90,
    valueUsd: 90,
    at: 1,
    effect: 'closed',
    positionSide: 'long',
  }
  for (const kind of ['stop', 'liquidation', 'target'] as const)
    await live['triggerHit'](connection('a', 'live'), fill, kind, 90)
  assert.deepEqual(notices, ['Stop hit', 'Liquidated'])
})

it('fill reconciliation and duplicate suppression never borrow another account’s matching order ID', async () => {
  const live = new UserLive('groundwork')
  const fill: Fill = {
    connectionId: 'a',
    fillId: 'f',
    orderId: 'same',
    market: 'BTC',
    side: 'sell',
    size: 1,
    price: 90,
    valueUsd: 90,
    at: 1,
    closedPnlUsd: 7,
  }
  live['recentFills'].push(fill, { ...fill, connectionId: 'b', closedPnlUsd: -500 })
  assert.deepEqual(
    (await live['ownFills']('a', 'same', 1, 0)).map((f) => f.closedPnlUsd),
    [7],
  )
  live['rememberOrder']('a', 'same')
  assert.equal(live['ownOrders'].includes('b:same'), false)
})
