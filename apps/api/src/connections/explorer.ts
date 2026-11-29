import { hyperliquidExplorer, type Mode } from '@soba/core'
import { eq } from 'drizzle-orm'
import { db } from '../db/client'
import { connection } from '../db/schema'
import { getActivity } from './repo'

/**
 * Hyperliquid rows point at its explorer: a fill at its transaction (its id is "hash:tid"),
 * anything else Sōba sent at the account's page, which lists every transaction. Exchanges
 * have no explorer, so their rows carry no link. Computed, never stored.
 */
export async function withExplorer<
  T extends {
    venue: string | null
    mode: Mode | null
    connectionId: string | null
    detail: Record<string, unknown>
  },
>(userId: string, rows: T[]): Promise<T[]> {
  if (!rows.some((r) => r.venue === 'hyperliquid')) return rows
  const refs = new Map(
    (
      await db
        .select({ id: connection.id, ref: connection.accountRef })
        .from(connection)
        .where(eq(connection.userId, userId))
    ).map((r) => [r.id, r.ref]),
  )
  return rows.map((row) => {
    if (row.venue !== 'hyperliquid' || !row.mode || typeof row.detail.url === 'string') return row
    const base = hyperliquidExplorer(row.mode)
    const fill = row.detail.fill as { fillId?: unknown } | undefined
    const hash = typeof fill?.fillId === 'string' ? fill.fillId.split(':')[0] : null
    const account = row.connectionId ? refs.get(row.connectionId) : undefined
    const url =
      hash && /^0x[0-9a-f]{64}$/i.test(hash)
        ? `${base}/tx/${hash}`
        : account && /^0x[0-9a-f]{40}$/i.test(account)
          ? `${base}/address/${account}`
          : null
    return url ? { ...row, detail: { ...row.detail, url } } : row
  })
}

/** One Activity row's explorer link (a wallet send's own, or Hyperliquid's), or null: for receipts outside the website. */
export async function explorerLinkFor(userId: string, activityId: string): Promise<string | null> {
  const row = await getActivity(userId, activityId)
  if (!row) return null
  const [linked] = await withExplorer(userId, [row])
  const url = linked?.detail.url
  return typeof url === 'string' && url.startsWith('https://') ? url : null
}
