import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import { eq } from 'drizzle-orm'
import { db, pool } from './db/client'
import { runMigrations } from './db/migrate'
import { user, vaultSecret } from './db/schema'
import { deleteSecret, openValue, readSecret, sealValue, storeSecret } from './vault'

/** Needs the local Postgres (pnpm db:up). */
describe('vault', () => {
  const owner = randomUUID()
  const other = randomUUID()

  before(async () => {
    await runMigrations()
    for (const id of [owner, other]) {
      await db.insert(user).values({ id, name: 'Vault test', email: `${id}@soba.test`, emailVerified: false })
    }
  })

  after(async () => {
    await db.delete(user).where(eq(user.id, owner))
    await db.delete(user).where(eq(user.id, other))
    await pool.end()
  })

  it('round-trips a secret and never stores the plaintext', async () => {
    const id = await storeSecret(owner, '0xsecret-agent-key')
    assert.equal(await readSecret(owner, id), '0xsecret-agent-key')
    const [row] = await db.select().from(vaultSecret).where(eq(vaultSecret.id, id))
    assert.ok(row)
    assert.ok(!JSON.stringify(row).includes('secret-agent-key'))
    await deleteSecret(id)
  })

  it("refuses to open another user's secret", async () => {
    const id = await storeSecret(owner, 'mine')
    await assert.rejects(() => readSecret(other, id))
    await deleteSecret(id)
  })

  it('detects tampering', async () => {
    const id = await storeSecret(owner, 'untouched')
    const [row] = await db.select().from(vaultSecret).where(eq(vaultSecret.id, id))
    const flipped = Buffer.from(row!.ciphertext, 'base64')
    flipped[0] = (flipped[0] ?? 0) ^ 0xff
    await db
      .update(vaultSecret)
      .set({ ciphertext: flipped.toString('base64') })
      .where(eq(vaultSecret.id, id))
    await assert.rejects(() => readSecret(owner, id))
    await deleteSecret(id)
  })

  it('seals a value to its label', () => {
    const packed = sealValue('ton:abc:key', 'session state')
    assert.equal(openValue('ton:abc:key', packed), 'session state')
    assert.ok(!packed.includes('session state'))
    assert.throws(() => openValue('ton:other:key', packed))
  })
})
