import { randomUUID } from 'node:crypto'
import type { VenueId } from '@soba/core'
import { and, eq, inArray, ne, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { connection, user } from '../db/schema'
import { dropLive, peekLive } from '../live/user-live'
import { setViewMode } from '../settings'
import { flattenLogin } from './flatten'
import { houseSecret, isHouseUser, TRY } from './house'
import { releaseSharedCoins } from './shared-holds'

/**
 * A visitor's Try: one seat of Sōba's practice
 * logins lent to them (their own Bybit, OKX and Hyperliquid), plus the shared
 * ones (Binance Demo). The visitor gets their own login rows that point at the
 * house logins; nobody else holds that seat until it comes back. Unused for
 * 12 minutes, it comes back: its orders cancelled, positions closed, topped up.
 */

/** A visitor's lent login points at the house login behind it. */
interface LentRef {
  user: string
  connection: string
  /** When the visitor last used Try (epoch ms). */
  seenAt: number
}

export interface TryStatus {
  apps: { venue: VenueId; connectionId: string }[]
  /** Apps whose seats are all taken now: this visitor's set comes without them. */
  busy: VenueId[]
  /** When this Try ends if unused. */
  until: number
}

const lentOf = (meta: Record<string, unknown>): LentRef | null => {
  const ref = meta.house as Partial<LentRef> | undefined
  return ref && typeof ref.user === 'string' && typeof ref.connection === 'string'
    ? { user: ref.user, connection: ref.connection, seenAt: Number(ref.seenAt ?? 0) }
    : null
}

/** Every lent login now (a visitor's row pointing at a house login). */
async function lentRows(where = sql`true`) {
  return db
    .select()
    .from(connection)
    .where(
      and(eq(connection.status, 'active'), sql`jsonb_typeof(${connection.meta}->'house') = 'object'`, where),
    )
}

/** Public facts copied from the house login, so the visitor's watch runs as the house's would. */
const COPIED = ['spot', 'transfer', 'hedgeMode', 'okxRegion', 'agentAddress'] as const

/**
 * Lend a seat to this visitor (or keep the one they have). Seats go one
 * visitor at a time, under a lock; shared logins go to everyone. Practice only.
 */
export async function startTry(guestId: string, opts: { switchView?: boolean } = {}): Promise<TryStatus> {
  const now = Date.now()
  const status = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('soba-try'))`)
    const own = await tx
      .select()
      .from(connection)
      .where(and(eq(connection.userId, guestId), inArray(connection.status, ['active', 'error'])))
    const lent = own.filter((c) => lentOf(c.meta))
    if (lent.length) {
      await tx
        .update(connection)
        .set({ meta: sql`jsonb_set(${connection.meta}, '{house,seenAt}', to_jsonb(${now}::bigint))` })
        .where(
          inArray(
            connection.id,
            lent.map((c) => c.id),
          ),
        )
    }
    const kept = lent.map((c) => ({ venue: c.venue, connectionId: c.id }))
    const house = await tx
      .select()
      .from(connection)
      .where(and(eq(connection.status, 'active'), sql`${connection.meta}->>'houseLogin' = 'true'`))
    const pooled = [...new Set(house.filter((h) => h.userId !== TRY.houseUser).map((h) => h.venue))]
    // Already holding a seat, or there are no seats at all: nothing more to lend.
    const hasSeat = lent.some((c) => lentOf(c.meta)?.user !== TRY.houseUser)
    if (lent.length && (hasSeat || pooled.length === 0))
      return { apps: kept, busy: [], fresh: false, added: false }
    const taken = new Set(
      (
        await tx
          .select({ meta: connection.meta })
          .from(connection)
          .where(
            and(eq(connection.status, 'active'), sql`jsonb_typeof(${connection.meta}->'house') = 'object'`),
          )
      )
        .map((r) => lentOf(r.meta)?.user)
        .filter((u): u is string => Boolean(u) && u !== TRY.houseUser),
    )
    const seats = [...new Set(house.filter((h) => h.userId !== TRY.houseUser).map((h) => h.userId))].sort(
      (a, b) => Number(a.split('-').pop()) - Number(b.split('-').pop()),
    )
    // A returned seat is lent again only once its clean-up (orders cancelled, positions closed) is done.
    const dirty = new Set(house.filter((h) => h.meta.dirty === true).map((h) => h.userId))
    const seat = seats.find((s) => !taken.has(s) && !dirty.has(s))
    // A venue the visitor already holds in Practice (the sandbox's paper account, or a login lent
    // earlier) is left as it is. A visitor who came while every seat was taken holds only the
    // shared logins: a seat that has come back since is lent to them now.
    const held = new Set(own.filter((c) => c.mode === 'test').map((c) => c.venue))
    const give = house.filter(
      (h) => (h.userId === seat || (!lent.length && h.userId === TRY.houseUser)) && !held.has(h.venue),
    )
    const rows = give.map((h) => ({
      id: randomUUID(),
      userId: guestId,
      venue: h.venue,
      mode: 'test' as const,
      status: 'active' as const,
      accountRef: h.accountRef,
      secretId: null,
      label: TRY.label,
      meta: {
        ...Object.fromEntries(COPIED.filter((k) => h.meta[k] !== undefined).map((k) => [k, h.meta[k]])),
        house: { user: h.userId, connection: h.id, seenAt: now } satisfies LentRef,
      },
    }))
    if (rows.length) {
      await tx.insert(connection).values(rows)
      // Lent: it needs cleaning before the next visitor.
      await tx
        .update(connection)
        .set({ meta: sql`${connection.meta} || '{"dirty":true}'::jsonb` })
        .where(
          inArray(
            connection.id,
            give.map((h) => h.id),
          ),
        )
    }
    return {
      apps: [...kept, ...rows.map((r) => ({ venue: r.venue, connectionId: r.id }))],
      busy: seat ? [] : pooled.filter((v) => !held.has(v)),
      fresh: !lent.length,
      added: lent.length > 0 && rows.length > 0,
    }
  })
  if (status.fresh && opts.switchView !== false) {
    await setViewMode(guestId, 'test')
    await peekLive(guestId)?.modeChanged()
  } else if (status.added || status.fresh) await peekLive(guestId)?.connectionsChanged()
  return { apps: status.apps, busy: status.busy, until: now + TRY.idleMs }
}

/** The visitor is still here: their seat stays theirs another half hour. */
export async function touchTry(guestId: string): Promise<boolean> {
  const rows = await db
    .update(connection)
    .set({ meta: sql`jsonb_set(${connection.meta}, '{house,seenAt}', to_jsonb(${Date.now()}::bigint))` })
    .where(and(eq(connection.userId, guestId), sql`jsonb_typeof(${connection.meta}->'house') = 'object'`))
    .returning({ id: connection.id })
  return rows.length > 0
}

/** The visitor's Try ends (they left, linked their own, or signed up): the seat goes back. */
export async function endTry(guestId: string): Promise<void> {
  releaseSharedCoins(guestId)
  await db
    .delete(connection)
    .where(and(eq(connection.userId, guestId), sql`jsonb_typeof(${connection.meta}->'house') = 'object'`))
  await peekLive(guestId)?.connectionsChanged()
}

/** Whether this visitor holds a Try now. */
export async function inTry(guestId: string): Promise<boolean> {
  return (await lentRows(eq(connection.userId, guestId))).length > 0
}

/**
 * Seats unused for 12 minutes come back, and every returned login is
 * cleaned for the next visitor (a shared one once nobody holds it).
 */
async function sweepTry(): Promise<{ ended: number; cleaned: number }> {
  const before = Date.now() - TRY.idleMs
  // A lent login whose house login was replaced (a new key) or removed is over, whatever its age.
  const live = new Set(
    (
      await db
        .select({ id: connection.id })
        .from(connection)
        .where(and(eq(connection.status, 'active'), sql`${connection.meta}->>'houseLogin' = 'true'`))
    ).map((r) => r.id),
  )
  const stale = (await lentRows()).filter(
    (r) => (lentOf(r.meta)?.seenAt ?? 0) < before || !live.has(lentOf(r.meta)?.connection ?? ''),
  )
  const visitors = [...new Set(stale.map((r) => r.userId))]
  // A guest's engine stops with their seat; a member keeps theirs (Real, their glasses, their own
  // Demo Hyperliquid): only the lent rows go.
  const guests = new Set(
    visitors.length
      ? (
          await db
            .select({ id: user.id })
            .from(user)
            .where(and(inArray(user.id, visitors), eq(user.isAnonymous, true)))
        ).map((r) => r.id)
      : [],
  )
  for (const id of visitors) {
    await endTry(id)
    if (guests.has(id)) dropLive(id)
  }
  const dirty = await db
    .select()
    .from(connection)
    .where(and(inArray(connection.status, ['active', 'error']), sql`${connection.meta}->>'dirty' = 'true'`))
  const held = new Set((await lentRows()).map((r) => lentOf(r.meta)?.connection))
  let cleaned = 0
  for (const login of dirty) {
    if (!isHouseUser(login.userId) || held.has(login.id)) continue
    try {
      const secret = await houseSecret({ user: login.userId, connection: login.id })
      if (secret) await flattenLogin(login, secret)
      await db
        .update(connection)
        .set({ meta: sql`${connection.meta} - 'dirty'` })
        .where(eq(connection.id, login.id))
      cleaned++
    } catch (error) {
      console.warn(`[try] cleaning a ${login.venue} login failed: ${String(error).slice(0, 120)}`)
    }
  }
  return { ended: visitors.length, cleaned }
}

export function startTrySweeper(): void {
  const run = () =>
    void sweepTry()
      .then(({ ended, cleaned }) => {
        if (ended || cleaned) console.log(`[try] ${ended} seat(s) back, ${cleaned} login(s) cleaned`)
      })
      .catch((error) => console.warn(`[try] sweep failed: ${String(error).slice(0, 120)}`))
  run()
  setInterval(run, TRY.sweepEveryMs).unref()
}

/** A Try visitor on glasses: a guest made for the device (as the website's anonymous sign-in makes one). */
export async function createGuest(): Promise<string> {
  const id = randomUUID()
  await db.insert(user).values({
    id,
    name: 'Guest',
    email: `guest-${id}@guest.soba.invalid`,
    emailVerified: false,
    isAnonymous: true,
  })
  return id
}

/** Guests still in Try (used in the last half hour) outlive the sandbox's one-hour sweep. */
export async function guestsInTry(): Promise<string[]> {
  const since = Date.now() - TRY.idleMs
  return (await lentRows(ne(connection.userId, '')))
    .filter((r) => (lentOf(r.meta)?.seenAt ?? 0) >= since)
    .map((r) => r.userId)
}
