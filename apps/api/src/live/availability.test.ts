// biome-ignore-all lint/complexity/useLiteralKeys: Exercise authoritative dispatch without changing production visibility.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { availability, type Card, DEFAULT_GLASSES_SETTINGS } from '@soba/core'
import type { CallRow } from '../calls/repo'
import { statusMessage } from '../calls/text'
import { encodeOpen } from '../cards/open'
import type { ConnectionRow } from '../connections/repo'
import { openWatch } from '../venues/registry'
import type { Intent } from '../voice/intent'
import { buildWorld, resolveIntent } from '../voice/world'
import { agentCheckDue } from './agent-check'
import { UserLive } from './user-live'

const conn = (id: string, venue: ConnectionRow['venue'], meta = {}): ConnectionRow => ({
  id,
  userId: 'availability-test',
  venue,
  mode: 'test',
  status: 'active',
  accountRef: id,
  secretId: 'fixture-never-read',
  meta,
  label: null,
  lastError: null,
  createdAt: new Date(),
  updatedAt: new Date(),
})
test('paused Bybit stays selected across lens, web, explicit voice and actual Telegram message words', async () => {
  const live = new UserLive('availability-test')
  const bybit = conn('bybit-practice', 'bybit', { tradingPaused: true })
  const hl = conn('hl-practice', 'hyperliquid')
  let dispatches = 0
  live['mode'] = 'test'
  live['connections'] = [bybit, hl]
  for (const c of [bybit, hl])
    live['watches'].set(c.id, {
      conn: c,
      watch: {
        stop() {},
        refresh: async () => {},
        execute: async () => {
          dispatches++
          return { ok: true, headline: 'sent' }
        },
        open: async () => {
          dispatches++
          return { ok: true, headline: 'sent' }
        },
      },
    })
  const id = encodeOpen(bybit.id, 'BTC', 'long', 25)
  const card: Card = {
    id: 'btc',
    kind: 'market',
    title: 'BTC',
    mode: 'test',
    body: [],
    actions: [{ id, label: 'Long BTC on Bybit', confirm: [] }],
  }
  const rendered = live['withAvailability'](card)
  assert.equal(rendered.actions[0]?.blocked?.copy, 'Trading is paused on Bybit')
  const reply = await live.execute(id)
  assert.deepEqual([reply.result.headline, reply.result.detail], ['Trading is paused on Bybit', 'Resume'])
  assert.equal(dispatches, 0)
  const portfolio = live.portfolio()
  const app = portfolio.connections.find((c) => c.connectionId === bybit.id)!
  const web = availability(app.venue, 'practice', 'open', app.login, 'web')
  assert.deepEqual(web.condition, rendered.actions[0]?.blocked)
  const world = buildWorld({
    portfolio,
    watchlist: [],
    quotes: new Map(),
    shortcuts: [],
    presets: DEFAULT_GLASSES_SETTINGS.presets,
    readOnly: false,
  })
  const spoken = resolveIntent(
    {
      kind: 'action',
      action: {
        verb: 'open',
        ref: [...world.apps].find(([, c]) => c.connectionId === bybit.id)![0],
        symbol: 'BTC',
        side: 'long',
      },
    } as Intent,
    world,
    () => 60000,
  )
  assert.deepEqual(spoken, { kind: 'refuse', lines: ['Trading is paused on Bybit', 'Resume'] })
  const row = {
    symbol: 'BTC',
    side: 'long',
    leverage: 2,
    entryLow: null,
    entryHigh: null,
    stop: 59000,
    targets: [62000],
    status: 'armed',
    outcome: 'untracked',
    sourceTitle: 'Fixture',
  } as CallRow
  const caption = statusMessage(row, false, [
    availability(app.venue, 'practice', 'copy-call', app.login, 'telegram').condition!,
  ])
  assert.match(caption, /Trading is paused on Bybit · Resume/)
  assert.doesNotMatch(caption, /Tap there to copy|Waiting on your glasses/)
})
test('legacy Practice Polymarket never opens a provider watch', () => {
  let reads = 0
  assert.equal(
    openWatch(conn('legacy', 'polymarket'), 'must-not-be-used', {
      onSnapshot: () => {
        reads++
      },
      onError: () => {
        reads++
      },
    }),
    null,
  )
  assert.equal(reads, 0)
})
test('an unrelated timeout cannot clear a known geographic refusal or dispatch an order', async () => {
  const live = new UserLive('availability-test')
  const bybit = conn('region-bybit', 'bybit', { regionBlocked: true })
  let dispatches = 0
  live['mode'] = 'test'
  live['connections'] = [bybit]
  live['health'].set(bybit.id, {
    regionBlocked: true,
    lastDataAt: Date.now(),
    lastErrorAt: null,
    lastError: null,
    saved: null,
    confirm: null,
  })
  live['watches'].set(bybit.id, {
    conn: bybit,
    watch: {
      stop() {},
      refresh: async () => {},
      open: async () => {
        dispatches++
        return { ok: true, headline: 'sent' }
      },
    },
  })
  try {
    live['onError'](bybit, 'WebSocket timed out')
    assert.equal(live.portfolio().connections[0]?.login.state, 'region-blocked')
    const reply = await live.execute(encodeOpen(bybit.id, 'BTC', 'long', 25))
    assert.equal(reply.result.ok, false)
    assert.equal(dispatches, 0)
  } finally {
    const timer = live['health'].get(bybit.id)?.confirm
    if (timer) clearTimeout(timer)
  }
})
test('agent rechecks use confirmed poll time and remain due when a poll failed', () => {
  const now = 10 * 86400000
  const c = conn('agent', 'hyperliquid', { agentAddress: '0xagent' })
  assert.equal(agentCheckDue(c, now), true)
  c.meta.agentCheck = { checkedAt: now - 86400000 + 1 }
  assert.equal(agentCheckDue(c, now), false)
  assert.equal(agentCheckDue(c, now + 1), true)
  // A login that never recorded its key is still checked (its key's address comes from the key).
  assert.equal(agentCheckDue(conn('seeded', 'hyperliquid', {}), now), true)
})
