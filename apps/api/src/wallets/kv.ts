import { and, eq, like } from 'drizzle-orm'
import { db } from '../db/client'
import { walletKv } from '../db/schema'
import { openValue, sealValue } from '../vault'

/**
 * A namespace of sealed key/value pairs in Postgres, cached in memory. Wallet
 * protocol clients keep their session state here (see `wallet_kv`). Writes go
 * straight through, so a restart resumes every session.
 */
export class SealedKv {
  private cache: Map<string, string> | null = null

  constructor(readonly namespace: string) {}

  private label(key: string): string {
    return `${this.namespace}:${key}`
  }

  private async load(): Promise<Map<string, string>> {
    if (this.cache) return this.cache
    const rows = await db.select().from(walletKv).where(eq(walletKv.namespace, this.namespace))
    const map = new Map<string, string>()
    for (const row of rows) {
      try {
        map.set(row.key, openValue(this.label(row.key), row.value))
      } catch {
        // A value sealed under another key can't be trusted: drop it.
      }
    }
    this.cache = map
    return map
  }

  async get(key: string): Promise<string | null> {
    return (await this.load()).get(key) ?? null
  }

  async set(key: string, value: string): Promise<void> {
    const map = await this.load()
    if (map.get(key) === value) return
    map.set(key, value)
    const sealed = sealValue(this.label(key), value)
    await db
      .insert(walletKv)
      .values({ namespace: this.namespace, key, value: sealed })
      .onConflictDoUpdate({ target: [walletKv.namespace, walletKv.key], set: { value: sealed } })
  }

  async remove(key: string): Promise<void> {
    ;(await this.load()).delete(key)
    await db.delete(walletKv).where(and(eq(walletKv.namespace, this.namespace), eq(walletKv.key, key)))
  }

  async entries(): Promise<[string, string][]> {
    return [...(await this.load()).entries()]
  }

  /** Forget everything in this namespace (a disconnected wallet). */
  async clear(): Promise<void> {
    this.cache = new Map()
    await db.delete(walletKv).where(eq(walletKv.namespace, this.namespace))
  }
}

/** Namespaces that start with a prefix (every TON connection's sessions). */
export async function namespacesWithPrefix(prefix: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ namespace: walletKv.namespace })
    .from(walletKv)
    .where(like(walletKv.namespace, `${prefix}%`))
  return rows.map((r) => r.namespace)
}
