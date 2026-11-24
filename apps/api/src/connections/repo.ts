import { randomUUID } from 'node:crypto'
import type { Mode, VenueId } from '@soba/core'
import { and, desc, eq, inArray, lt } from 'drizzle-orm'
import { db } from '../db/client'
import { activity, connection } from '../db/schema'
import { deleteSecret } from '../vault'

export type ConnectionRow = typeof connection.$inferSelect

export async function listConnections(userId: string): Promise<ConnectionRow[]> {
  return db
    .select()
    .from(connection)
    .where(and(eq(connection.userId, userId), inArray(connection.status, ['active', 'error', 'pending'])))
    .orderBy(desc(connection.createdAt))
}

export async function activeConnections(userId: string): Promise<ConnectionRow[]> {
  return db
    .select()
    .from(connection)
    .where(and(eq(connection.userId, userId), eq(connection.status, 'active')))
}

export async function getConnection(userId: string, id: string): Promise<ConnectionRow | null> {
  const [row] = await db
    .select()
    .from(connection)
    .where(and(eq(connection.id, id), eq(connection.userId, userId)))
    .limit(1)
  return row ?? null
}

export async function createConnection(input: {
  userId: string
  venue: VenueId
  mode: Mode
  accountRef: string
  secretId: string | null
  meta: Record<string, unknown>
  status?: 'pending' | 'active'
}): Promise<ConnectionRow> {
  const [row] = await db
    .insert(connection)
    .values({ id: randomUUID(), status: input.status ?? 'pending', ...input })
    .returning()
  return row!
}

export async function setConnectionStatus(
  id: string,
  status: ConnectionRow['status'],
  lastError: string | null = null,
): Promise<void> {
  await db.update(connection).set({ status, lastError }).where(eq(connection.id, id))
}

/** Revoke: forget the secret first so nothing can sign for this connection again. */
export async function revokeConnection(row: ConnectionRow): Promise<void> {
  if (row.secretId) await deleteSecret(row.secretId)
  await db
    .update(connection)
    .set({ status: 'revoked', secretId: null, lastError: null })
    .where(eq(connection.id, row.id))
}

/** Pending connections that were never approved are dropped after an hour. */
export async function dropStalePending(userId: string): Promise<void> {
  const cutoff = new Date(Date.now() - 60 * 60 * 1000)
  const stale = await db
    .select()
    .from(connection)
    .where(
      and(eq(connection.userId, userId), eq(connection.status, 'pending'), lt(connection.createdAt, cutoff)),
    )
  for (const row of stale) await revokeConnection(row)
}

export async function logActivity(input: {
  userId: string
  connectionId?: string | null
  venue?: VenueId | null
  mode?: Mode | null
  kind: string
  status: 'done' | 'failed'
  summary: string
  detail?: Record<string, unknown>
}): Promise<void> {
  await db.insert(activity).values({
    id: randomUUID(),
    userId: input.userId,
    connectionId: input.connectionId ?? null,
    venue: input.venue ?? null,
    mode: input.mode ?? null,
    kind: input.kind,
    status: input.status,
    summary: input.summary,
    detail: input.detail ?? {},
  })
}

export async function listActivity(userId: string, limit = 50) {
  return db
    .select()
    .from(activity)
    .where(eq(activity.userId, userId))
    .orderBy(desc(activity.createdAt))
    .limit(limit)
}
