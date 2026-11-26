import { and, eq, inArray, sql } from 'drizzle-orm'
import { allLiveConnections, type ConnectionRow } from '../connections/repo'
import { db } from '../db/client'
import { connection } from '../db/schema'
import { info } from '../venues/hyperliquid/clients'
import { peekLive } from './user-live'

const DAY = 86_400_000
export function agentCheckDue(conn: ConnectionRow, now: number): boolean {
  const checked = (conn.meta.agentCheck as { checkedAt?: number } | undefined)?.checkedAt
  return (
    conn.venue === 'hyperliquid' &&
    Boolean(conn.secretId) &&
    typeof conn.meta.agentAddress === 'string' &&
    (typeof checked !== 'number' || now - checked >= DAY)
  )
}

/** Compare credential identity AND query start. A delayed result cannot revoke a replacement. */
export async function recheckAgent(conn: ConnectionRow): Promise<boolean> {
  const checkedAt = Date.now()
  const address = String(conn.meta.agentAddress).toLowerCase()
  // Failure throws: absence and an unreachable provider are never the same evidence.
  const agents = await info[conn.mode].extraAgents({ user: conn.accountRef as `0x${string}` })
  const agent = agents.find((a) => a.address.toLowerCase() === address)
  const patch = {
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
        sql`lower(${connection.meta}->>'agentAddress') = ${address}`,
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
