import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, test } from 'node:test'
import { eq } from 'drizzle-orm'
import { db, pool } from '../db/client'
import { runMigrations } from '../db/migrate'
import { connection, user, vaultSecret } from '../db/schema'
import { readSecret, storeSecret } from '../vault'
import {
  activatePendingHyperliquid,
  createConnection,
  getConnection,
  mergeConnectionMeta,
  observePrivateUse,
  revokeConnection,
} from './repo'

const owner = randomUUID()
before(async () => {
  await runMigrations()
  await db
    .insert(user)
    .values({ id: owner, name: 'Approval fixture', email: `${owner}@soba.test`, emailVerified: false })
})
beforeEach(async () => {
  await db.delete(connection).where(eq(connection.userId, owner))
  await db.delete(vaultSecret).where(eq(vaultSecret.userId, owner))
})
after(async () => {
  await db.delete(user).where(eq(user.id, owner))
  await pool.end()
})
const make = async (status: 'active' | 'pending', address: string) =>
  createConnection({
    userId: owner,
    venue: 'hyperliquid',
    mode: 'test',
    accountRef: 'fixture',
    status,
    secretId: await storeSecret(owner, 'fixture-not-a-wallet-key'),
    meta: { agentAddress: address },
  })

test('activation transfers the slot atomically and stale pending cleanup cannot revoke the approved key', async () => {
  const old = await make('active', 'old')
  const pending = await make('pending', 'new')
  assert.equal(
    await activatePendingHyperliquid(pending, {
      address: 'new',
      present: true,
      checkedAt: Date.now(),
      validUntil: null,
    }),
    true,
  )
  assert.equal((await getConnection(owner, old.id))?.status, 'revoked')
  await assert.rejects(readSecret(owner, old.secretId!))
  await revokeConnection(pending) // selected before the activation completed
  const approved = await getConnection(owner, pending.id)
  assert.equal(approved?.status, 'active')
  assert.equal(approved?.secretId, pending.secretId)
})
test('a delayed activation of a revoked credential cannot replace the working slot', async () => {
  const pending = await make('pending', 'stale')
  await revokeConnection(pending)
  const working = await make('active', 'replacement')
  assert.equal(await activatePendingHyperliquid(pending, { present: true }), false)
  assert.equal((await getConnection(owner, pending.id))?.status, 'revoked')
  assert.equal((await getConnection(owner, working.id))?.secretId, working.secretId)
})
test('concurrent observations preserve pause and cannot authenticate a replacement key', async () => {
  const secretId = await storeSecret(owner, 'okx-fixture')
  const row = await createConnection({
    userId: owner,
    venue: 'okx',
    mode: 'live',
    accountRef: 'fixture',
    status: 'active',
    secretId,
    meta: {},
  })
  await Promise.all([
    mergeConnectionMeta(row.id, { tradingPaused: true }),
    observePrivateUse(row.id, secretId, 200),
  ])
  await observePrivateUse(row.id, secretId, 100)
  await observePrivateUse(row.id, 'old-key', 999)
  const saved = await getConnection(owner, row.id)
  assert.equal(saved?.meta.tradingPaused, true)
  assert.equal(saved?.meta.lastPrivateUseAt, 200)
})
