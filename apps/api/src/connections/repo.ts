import { randomUUID } from 'node:crypto'
import type { Mode, MoneyRowStatus, ShortcutOutcome, VenueId } from '@soba/core'
import { PROVIDER, VENUE_IDS } from '@soba/core'
import { and, desc, eq, gt, gte, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { activity, connection, vaultSecret } from '../db/schema'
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
  await db
    .update(connection)
    .set({ meta: sql`${connection.meta} || ${JSON.stringify(patch)}::jsonb` })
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
  label?: string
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

/** Swap a connection's secret (or remove it), deleting the old one, and merge metadata. */
export async function setConnectionSecret(
  row: ConnectionRow,
  secretId: string | null,
  meta: Record<string, unknown>,
): Promise<void> {
  if (row.secretId && row.secretId !== secretId) await deleteSecret(row.secretId)
  await db
    .update(connection)
    .set({ secretId, meta: sql`${connection.meta} || ${JSON.stringify(meta)}::jsonb` })
    .where(eq(connection.id, row.id))
}

/** Revoke: forget the secret first so nothing can sign for this connection again. */
export async function revokeConnection(row: ConnectionRow): Promise<void> {
  const revoked = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(connection).where(eq(connection.id, row.id)).for('update')
    // A cleanup that selected an old pending row must not revoke a newly approved credential.
    if (!current || (row.status === 'pending' && current.status !== 'pending')) return null
    await tx
      .update(connection)
      .set({ status: 'revoked', secretId: null, lastError: null })
      .where(eq(connection.id, row.id))
    if (current.secretId) await tx.delete(vaultSecret).where(eq(vaultSecret.id, current.secretId))
    return current
  })
  if (!revoked) return
  if (revoked.venue === 'gram') await tonDisconnect(revoked.id).catch(() => {})
  if (typeof revoked.meta.nansenAlertId === 'string')
    await unwatchWalletAddress(revoked.meta.nansenAlertId).catch(() => {})
  if (revoked.venue === 'trust' && typeof revoked.meta.topic === 'string' && walletConnectEnabled())
    await wcDisconnect(revoked.meta.topic).catch(() => {})
}

/** The verified pending agent and the old slot move together, or neither changes. */
export async function activatePendingHyperliquid(
  expected: ConnectionRow,
  check: Record<string, unknown>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`${expected.userId}:hyperliquid:${expected.mode}`}, 0))`,
    )
    const rows = await tx
      .select()
      .from(connection)
      .where(
        and(
          eq(connection.userId, expected.userId),
          eq(connection.venue, 'hyperliquid'),
          eq(connection.mode, expected.mode),
        ),
      )
      .orderBy(connection.id)
      .for('update')
    const current = rows.find((c) => c.id === expected.id)
    if (
      current?.status !== 'pending' ||
      !current.secretId ||
      current.secretId !== expected.secretId ||
      current.accountRef !== expected.accountRef ||
      current.meta.agentAddress !== expected.meta.agentAddress
    )
      return false
    const [secret] = await tx
      .select({ id: vaultSecret.id })
      .from(vaultSecret)
      .where(and(eq(vaultSecret.id, current.secretId), eq(vaultSecret.userId, current.userId)))
      .for('update')
    if (!secret) return false
    for (const old of rows.filter((c) => c.id !== current.id && LIVE_STATUSES.includes(c.status))) {
      await tx
        .update(connection)
        .set({ status: 'revoked', secretId: null, lastError: null })
        .where(eq(connection.id, old.id))
      if (old.secretId) await tx.delete(vaultSecret).where(eq(vaultSecret.id, old.secretId))
    }
    await tx
      .update(connection)
      .set({
        status: 'active',
        lastError: null,
        meta: sql`${connection.meta} || ${JSON.stringify({ agentCheck: check })}::jsonb`,
      })
      .where(eq(connection.id, current.id))
    return true
  })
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

/** A new attempt replaces any unfinished one for the same app and mode (its unapproved key goes too). */
export async function dropPending(userId: string, venue: VenueId, mode: Mode): Promise<void> {
  const rows = await db
    .select()
    .from(connection)
    .where(
      and(
        eq(connection.userId, userId),
        eq(connection.venue, venue),
        eq(connection.mode, mode),
        eq(connection.status, 'pending'),
      ),
    )
  for (const row of rows) await revokeConnection(row)
}

export async function logActivity(input: {
  userId: string
  connectionId?: string | null
  venue?: VenueId | null
  mode?: Mode | null
  kind: string
  /**
   * `muted`: an alert that fired while alerts were muted (kept here, not shown on the lens).
   * Shortcuts (kind `shortcut`) record how each run ended: proposed, filled, failed, expired,
   * skipped or notified.
   */
  status: 'muted' | MoneyRowStatus | ShortcutOutcome
  summary: string
  detail?: Record<string, unknown>
}): Promise<string> {
  const id = randomUUID()
  await db.insert(activity).values({
    id,
    userId: input.userId,
    connectionId: input.connectionId ?? null,
    venue: input.venue ?? null,
    mode: input.mode ?? null,
    kind: input.kind,
    status: input.status,
    summary: input.summary,
    detail: input.detail ?? {},
  })
  return id
}

/**
 * One event, one record: a shortcut's proposal and how it ended (skipped,
 * expired, done) are the same row, its status and words updated in place.
 */
export async function updateActivity(
  id: string,
  userId: string,
  change: { status: string; summary: string; detail?: Record<string, unknown> },
): Promise<boolean> {
  const [row] = await db
    .select()
    .from(activity)
    .where(and(eq(activity.id, id), eq(activity.userId, userId)))
  if (!row) return false
  await db
    .update(activity)
    .set({
      status: change.status,
      summary: change.summary,
      detail: { ...row.detail, ...(change.detail ?? {}) },
    })
    .where(eq(activity.id, id))
  return true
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
const ORDER_KINDS = [
  'close',
  'margin',
  'stop',
  'clearStop',
  'target',
  'clearTarget',
  'leverage',
  'open',
  'reduce',
  'cancel',
  'sell',
  'buy',
  'fill',
  'send',
  'copy',
  'swap',
  'transfer',
] as const

/**
 * Activity, newest first, a page at a time: `before` is the last item's time
 * from the previous page. `kind` narrows to trades, connections or alerts.
 * Rows that belong to no mode (a watchlist price alert) show in both.
 */
/** A resting order was cancelled: the row that placed it says so (matched by the app's order id). */
export async function markOrderCancelled(
  userId: string,
  connectionId: string,
  venueRef: string,
): Promise<void> {
  await db
    .update(activity)
    .set({ status: 'cancelled', detail: sql`${activity.detail} || '{"state":"cancelled"}'::jsonb` })
    .where(
      and(
        eq(activity.userId, userId),
        eq(activity.connectionId, connectionId),
        eq(activity.status, 'resting'),
        sql`${activity.detail}->>'venueRef' = ${venueRef}`,
      ),
    )
}

/** One Activity row of this user's (a money send's result page watches its row until it settles). */
export async function getActivity(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(activity)
    .where(and(eq(activity.id, id), eq(activity.userId, userId)))
  return row ?? null
}

export async function listActivity(
  userId: string,
  options: {
    limit?: number
    before?: Date
    kind?: 'orders' | 'bets' | 'swaps' | 'connections' | 'alerts' | 'shortcuts'
    /** Only rows from this time on (Activity's date filter). */
    since?: Date
    mode?: Mode
    /** One app's history only (its own page). The user filter still applies. */
    connectionId?: string
    /** Only fills, or everything but fills (the lens reads them apart, so a bot's fills can't crowd out the rest). */
    fills?: 'only' | 'none'
    /** Rows strictly after this one in the list's order (time, then id): a stable page cursor. */
    after?: { at: Date; id: string }
  } = {},
) {
  const conditions = [eq(activity.userId, userId)]
  if (options.connectionId) conditions.push(eq(activity.connectionId, options.connectionId))
  if (options.mode) {
    const inMode = or(eq(activity.mode, options.mode), isNull(activity.mode))
    if (inMode) conditions.push(inMode)
  }
  if (options.mode === 'test') {
    const unavailable = VENUE_IDS.filter((v) => !PROVIDER[v].practice)
    conditions.push(
      sql`(${activity.venue} is null or ${activity.venue} not in (${sql.join(
        unavailable.map((v) => sql`${v}`),
        sql`, `,
      )}))`,
    )
  }
  if (options.before) conditions.push(lt(activity.createdAt, options.before))
  if (options.since) conditions.push(gte(activity.createdAt, options.since))
  // Trades are everything but bets; bets are Polymarket's own (bought, sold, claimed).
  if (options.kind === 'orders') {
    conditions.push(inArray(activity.kind, [...ORDER_KINDS]))
    conditions.push(sql`(${activity.venue} is null or ${activity.venue} <> 'polymarket')`)
  }
  if (options.kind === 'bets')
    conditions.push(sql`(${activity.kind} = 'bet' or ${activity.venue} = 'polymarket')`)
  if (options.kind === 'swaps')
    conditions.push(inArray(activity.kind, ['swap', 'transfer', 'send', 'earn', 'fund', 'deposit']))
  // Settings: apps connected or removed, trading paused or resumed.
  if (options.kind === 'connections')
    conditions.push(inArray(activity.kind, ['connect', 'disconnect', 'trading']))
  if (options.kind === 'alerts') conditions.push(inArray(activity.kind, ['alert', 'call']))
  if (options.kind === 'shortcuts') conditions.push(eq(activity.kind, 'shortcut'))
  if (options.after) {
    const after = or(
      lt(activity.createdAt, options.after.at),
      and(eq(activity.createdAt, options.after.at), lt(activity.id, options.after.id)),
    )
    if (after) conditions.push(after)
  }
  if (options.fills === 'only') conditions.push(eq(activity.kind, 'fill'))
  if (options.fills === 'none') conditions.push(ne(activity.kind, 'fill'))
  return db
    .select()
    .from(activity)
    .where(and(...conditions))
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(options.limit ?? 50)
}

/** A successful authenticated observation advances monotonically; marks never call this. */
export async function observePrivateUse(id: string, credentialId: string | null, at: number): Promise<void> {
  if (!credentialId) return
  await db
    .update(connection)
    .set({
      meta: sql`${connection.meta} || jsonb_build_object('lastPrivateUseAt', greatest(coalesce((${connection.meta}->>'lastPrivateUseAt')::bigint, 0), ${at}::bigint))`,
    })
    .where(
      and(
        eq(connection.id, id),
        eq(connection.secretId, credentialId),
        eq(connection.venue, 'okx'),
        eq(connection.mode, 'live'),
        inArray(connection.status, LIVE_STATUSES),
      ),
    )
}
