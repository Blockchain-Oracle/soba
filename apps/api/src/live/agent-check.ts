import { and, eq, inArray, sql } from 'drizzle-orm'
import { privateKeyToAccount } from 'viem/accounts'
import { allLiveConnections, type ConnectionRow } from '../connections/repo'
import { db } from '../db/client'
import { connection } from '../db/schema'
import { readSecret } from '../vault'
import { info } from '../venues/hyperliquid/clients'
import { peekLive } from './user-live'

const DAY = 86_400_000
/**
 * Every Hyperliquid login with a key is checked daily, including one that
 * never recorded which key it approved (older and seeded logins): its key's
 * address is worked out from the key itself and saved with the check.
 */
export function agentCheckDue(conn: ConnectionRow, now: number): boolean {
  const checked = (conn.meta.agentCheck as { checkedAt?: number } | undefined)?.checkedAt
  return (
    conn.venue === 'hyperliquid' &&
    Boolean(conn.secretId) &&
    (typeof checked !== 'number' || now - checked >= DAY)
  )
}

/** The approved key's address: as recorded at approval, else from the stored key (never logged). */
async function agentAddressOf(conn: ConnectionRow): Promise<string> {
  if (typeof conn.meta.agentAddress === 'string') return conn.meta.agentAddress.toLowerCase()
  const key = await readSecret(conn.userId, conn.secretId as string)
  return privateKeyToAccount((key.startsWith('0x') ? key : `0x${key}`) as `0x${string}`).address.toLowerCase()
}

/** Compare credential identity AND query start. A delayed result cannot revoke a replacement. */
export async function recheckAgent(conn: ConnectionRow): Promise<boolean> {
  const checkedAt = Date.now()
  const address = await agentAddressOf(conn)
  // Failure throws: absence and an unreachable provider are never the same evidence.
  const agents = await info[conn.mode].extraAgents({ user: conn.accountRef as `0x${string}` })
  const agent = agents.find((a) => a.address.toLowerCase() === address)
  const patch = {
    agentAddress: address,
    agentCheck: { address, checkedAt, present: Boolean(agent), validUntil: agent?.validUntil ?? null },
  }
  const updated = await db
    .update(connection)
    .set({ meta: sql`${connection.meta} || ${JSON.stringify(patch)}::jsonb` })
    .where(
      and(
        eq(connection.id, conn.id),
        eq(connection.userId, conn.userId),
        eq(connection.venue, 'hyperliquid'),
        eq(connection.mode, conn.mode),
        eq(connection.accountRef, conn.accountRef),
        eq(connection.secretId, conn.secretId!),
        inArray(connection.status, ['active', 'error']),
        sql`coalesce(lower(${connection.meta}->>'agentAddress'), ${address}) = ${address}`,
        sql`coalesce((${connection.meta}->'agentCheck'->>'checkedAt')::bigint, 0) <= ${checkedAt}`,
      ),
    )
    .returning({ id: connection.id })
  if (!updated.length) return false
  await peekLive(conn.userId)?.connectionsChanged()
  return true
}

export function startAgentChecks(): void {
  let running = false
  const sweep = async () => {
    if (running) return
    running = true
    try {
      for (const conn of await allLiveConnections())
        if (agentCheckDue(conn, Date.now())) {
          await recheckAgent(conn).catch(() => {
            /* Keep last confirmed evidence; retry next sweep. */
          })
        }
    } finally {
      running = false
    }
  }
  void sweep().catch(() => {})
  setInterval(() => void sweep().catch(() => {}), 3_600_000).unref()
}
