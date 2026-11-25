import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from './db/client'
import { vaultSecret } from './db/schema'
import { env } from './env'

/**
 * Envelope encryption for user secrets (exchange keys, agent private keys).
 * Each secret gets its own random 256-bit data key; the data key is wrapped
 * with the master key (VAULT_MASTER_KEY, from Coolify secrets, never in the
 * database). AES-256-GCM authenticates both layers and binds each ciphertext
 * to its owner via AAD, so a row copied to another user fails to decrypt.
 * Rotation: add a new key version and re-wrap data keys; ciphertexts stay.
 */

const ALGO = 'aes-256-gcm'
const KEK_VERSION = 'v1'

function masterKey(): Buffer {
  const key = Buffer.from(env.VAULT_MASTER_KEY, 'base64')
  if (key.length !== 32) throw new Error('VAULT_MASTER_KEY must be 32 bytes, base64-encoded')
  return key
}

function seal(key: Buffer, plaintext: Buffer, aad: Buffer) {
  const iv = randomBytes(12)
  const cipher = createCipheriv(ALGO, key, iv)
  cipher.setAAD(aad)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return { iv, ciphertext, tag: cipher.getAuthTag() }
}

function open(key: Buffer, iv: Buffer, ciphertext: Buffer, tag: Buffer, aad: Buffer): Buffer {
  const decipher = createDecipheriv(ALGO, key, iv)
  decipher.setAAD(aad)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

/** Encrypt and store a secret. Returns the vault id to keep on the connection. */
export async function storeSecret(userId: string, plaintext: string): Promise<string> {
  const id = randomUUID()
  const aad = Buffer.from(`${userId}:${id}`)
  const dataKey = randomBytes(32)
  const data = seal(dataKey, Buffer.from(plaintext, 'utf8'), aad)
  // The wrapped key carries its own IV and tag, packed as iv|tag|ciphertext.
  const wrapped = seal(masterKey(), dataKey, aad)
  await db.insert(vaultSecret).values({
    id,
    userId,
    kekVersion: KEK_VERSION,
    wrappedKey: Buffer.concat([wrapped.iv, wrapped.tag, wrapped.ciphertext]).toString('base64'),
    iv: data.iv.toString('base64'),
    tag: data.tag.toString('base64'),
    ciphertext: data.ciphertext.toString('base64'),
  })
  dataKey.fill(0)
  return id
}

/** Decrypt a secret for immediate use. Never log or persist the result. */
export async function readSecret(userId: string, id: string): Promise<string> {
  const [row] = await db.select().from(vaultSecret).where(eq(vaultSecret.id, id)).limit(1)
  if (!row || row.userId !== userId) throw new Error('Secret not found')
  const aad = Buffer.from(`${userId}:${id}`)
  const packed = Buffer.from(row.wrappedKey, 'base64')
  const dataKey = open(masterKey(), packed.subarray(0, 12), packed.subarray(28), packed.subarray(12, 28), aad)
  const plain = open(
    dataKey,
    Buffer.from(row.iv, 'base64'),
    Buffer.from(row.ciphertext, 'base64'),
    Buffer.from(row.tag, 'base64'),
    aad,
  )
  dataKey.fill(0)
  return plain.toString('utf8')
}

export async function deleteSecret(id: string): Promise<void> {
  await db.delete(vaultSecret).where(eq(vaultSecret.id, id))
}

/**
 * Seal a small value that lives outside `vault_secret` (wallet protocol session
 * state). AES-256-GCM under the master key, bound to `label` (AAD), packed as
 * `v1.iv.tag.ciphertext`: a value copied under another label fails to open.
 */
export function sealValue(label: string, plaintext: string): string {
  const sealed = seal(masterKey(), Buffer.from(plaintext, 'utf8'), Buffer.from(label))
  const parts = [sealed.iv, sealed.tag, sealed.ciphertext].map((part) => part.toString('base64'))
  return [KEK_VERSION, ...parts].join('.')
}

export function openValue(label: string, packed: string): string {
  const [version, iv, tag, ciphertext] = packed.split('.')
  if (version !== KEK_VERSION || !iv || !tag || !ciphertext) {
    throw new Error('Unknown sealed value format')
  }
  return open(
    masterKey(),
    Buffer.from(iv, 'base64'),
    Buffer.from(ciphertext, 'base64'),
    Buffer.from(tag, 'base64'),
    Buffer.from(label),
  ).toString('utf8')
}
