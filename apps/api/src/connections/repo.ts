import { randomUUID } from 'node:crypto'
import type { Mode, VenueId } from '@soba/core'
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { activity, connection } from '../db/schema'
import { unwatchWalletAddress } from '../nansen/alerts'
import { deleteSecret } from '../vault'
import { walletConnectEnabled, wcDisconnect } from '../wallets/evm/walletconnect'
import { tonDisconnect } from '../wallets/ton/connect'

export type ConnectionRow = typeof connection.$inferSelect

export async function listConnections(userId: string): Promise<ConnectionRow[]> {
  return db
    .select()
    .from(connection)
    .where(and(eq(connection.userId, userId), inArray(connection.status, ['active', 'error', 'pending'])))
    .orderBy(desc(connection.createdAt))
}

/** Statuses that hold an app's slot: working, or working but currently failing. */
const LIVE_STATUSES: ConnectionRow['status'][] = ['active', 'error']

/** Connections that should stream data (working ones, and failing ones so they can recover). */
export async function liveConnections(userId: string): Promise<ConnectionRow[]> {
  return db
    .select()
    .from(connection)
    .where(and(eq(connection.userId, userId), inArray(connection.status, LIVE_STATUSES)))
}

/** Every user's streaming connections, for the hourly history sampler. */
export async function allLiveConnections(): Promise<ConnectionRow[]> {
  return db.select().from(connection).where(inArray(connection.status, LIVE_STATUSES))
}

/** Add or replace a few metadata fields on a connection, keeping the rest. */
export async function mergeConnectionMeta(id: string, patch: Record<string, unknown>): Promise<void> {
  const [row] = await db.select({ meta: connection.meta }).from(connection).where(eq(connection.id, id))
  if (!row) return
  await db
    .update(connection)
    .set({ meta: { ...row.meta, ...patch } })
    .where(eq(connection.id, id))
}

/** The working connection a Nansen alert belongs to (its id is kept in the connection's metadata). */
export async function connectionsWithAlert(alertId: string): Promise<ConnectionRow[]> {
  return db
    .select()
    .from(connection)
    .where(
      and(sql`${connection.meta}->>'nansenAlertId' = ${alertId}`, inArray(connection.status, LIVE_STATUSES)),
    )
}

/**
 * Each app holds one Live and one Practice login. Connecting a new one
 * revokes whatever held that slot (keys deleted), except `keepId`.
 */
export async function vacateSlot(
  userId: string,
  venue: VenueId,
  mode: Mode,
  keepId?: string,
): Promise<ConnectionRow[]> {
  const holders = await db
    .select()
    .from(connection)
    .where(
      and(
        eq(connection.userId, userId),
        eq(connection.venue, venue),
        eq(connection.mode, mode),
        inArray(connection.status, LIVE_STATUSES),
      ),
    )
  const replaced = holders.filter((row) => row.id !== keepId)
  for (const row of replaced) await revokeConnection(row)
  return replaced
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

/** A wallet answered the pairing: fill in its address and details, and make it live. */
export async function activateWalletConnection(
  id: string,
  accountRef: string,
  meta: Record<string, unknown>,
): Promise<void> {
  await db
    .update(connection)
    .set({ accountRef, meta, status: 'active', lastError: null })
    .where(eq(connection.id, id))
}

/** A live connection's health as last seen by the engine: working, or failing and why. */
export async function setConnectionHealth(id: string, failing: string | null): Promise<void> {
  await db
    .update(connection)
    .set({ status: failing ? 'error' : 'active', lastError: failing })
    .where(and(eq(connection.id, id), inArray(connection.status, LIVE_STATUSES)))
}

export async function setConnectionStatus(
  id: string,
  status: ConnectionRow['status'],
  lastError: string | null = null,
): Promise<void> {
  await db.update(connection).set({ status, lastError }).where(eq(connection.id, id))
}

/** Swap a connection's secret (or remove it), deleting the old one, and merge metadata. */
export async function setConnectionSecret(
  row: ConnectionRow,
  secretId: string | null,
  meta: Record<string, unknown>,
): Promise<void> {
  if (row.secretId && row.secretId !== secretId) await deleteSecret(row.secretId)
  await db
    .update(connection)
    .set({ secretId, meta: { ...row.meta, ...meta } })
    .where(eq(connection.id, row.id))
}

/** Revoke: forget the secret first so nothing can sign for this connection again. */
export async function revokeConnection(row: ConnectionRow): Promise<void> {
  if (row.secretId) await deleteSecret(row.secretId)
  // Wallets: end the session with the wallet app and delete its keys.
  if (row.venue === 'gram') await tonDisconnect(row.id).catch(() => {})
  // Trust: stop Nansen's alert on the address.
  if (typeof row.meta.nansenAlertId === 'string')
    await unwatchWalletAddress(row.meta.nansenAlertId).catch(() => {})
  if (row.venue === 'trust' && typeof row.meta.topic === 'string' && walletConnectEnabled()) {
    await wcDisconnect(row.meta.topic).catch(() => {})
  }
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
  /** `muted`: an alert that fired while alerts were muted (kept here, not shown on the lens). */
  status: 'done' | 'failed' | 'muted'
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

/**
 * Alerts that fired since `since`, by rule key, so a restarted engine keeps
 * their cooldown instead of firing them again.
 */
export async function recentAlertKeys(userId: string, since: Date): Promise<Map<string, number>> {
  const rows = await db
    .select({ detail: activity.detail, createdAt: activity.createdAt })
    .from(activity)
    .where(and(eq(activity.userId, userId), eq(activity.kind, 'alert'), gt(activity.createdAt, since)))
  const keys = new Map<string, number>()
  for (const row of rows) {
    const key = row.detail.key
    if (typeof key !== 'string') continue
    keys.set(key, Math.max(keys.get(key) ?? 0, row.createdAt.getTime()))
  }
  return keys
}

/** Kinds that are trades (Sōba's own orders and fills from anywhere). */
export const ORDER_KINDS = [
  'close',
  'margin',
  'stop',
  'clearStop',
  'sell',
  'buy',
  'fill',
  'send',
  'copy',
] as const

/**
 * Activity, newest first, a page at a time: `before` is the last item's time
 * from the previous page. `kind` narrows to trades, connections or alerts.
 * Rows that belong to no mode (a watchlist price alert) show in both.
 */
export async function listActivity(
  userId: string,
  options: {
    limit?: number
    before?: Date
    kind?: 'orders' | 'connections' | 'alerts'
    mode?: Mode
  } = {},
) {
  const conditions = [eq(activity.userId, userId)]
  if (options.mode) {
    const inMode = or(eq(activity.mode, options.mode), isNull(activity.mode))
    if (inMode) conditions.push(inMode)
  }
  if (options.before) conditions.push(lt(activity.createdAt, options.before))
  if (options.kind === 'orders') conditions.push(inArray(activity.kind, [...ORDER_KINDS]))
  if (options.kind === 'connections') conditions.push(inArray(activity.kind, ['connect', 'disconnect']))
  if (options.kind === 'alerts') conditions.push(inArray(activity.kind, ['alert', 'call']))
  return db
    .select()
    .from(activity)
    .where(and(...conditions))
    .orderBy(desc(activity.createdAt))
    .limit(options.limit ?? 50)
}
