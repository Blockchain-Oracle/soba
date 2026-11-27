import { randomUUID } from 'node:crypto'
import { CALLS, type CallDto, type CallOutcome, type ScorecardDto, type Ticket } from '@soba/core'
import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { activity, callFollow, callSource, tradeCall } from '../db/schema'

/** Calls, where they come from, who follows a channel, and each caller's record. */

export type CallRow = typeof tradeCall.$inferSelect
export type SourceRow = typeof callSource.$inferSelect

export interface SourceInput {
  id: string
  kind: SourceRow['kind']
  title: string
  username: string | null
}

/** Remember a source (its title and username can change; the id can't). */
export async function upsertSource(
  source: SourceInput,
  extra: { botAdmin?: boolean; addedBy?: string | null } = {},
): Promise<void> {
  await db
    .insert(callSource)
    .values({ ...source, ...extra })
    .onConflictDoUpdate({
      target: callSource.id,
      set: { title: source.title, username: source.username, ...extra },
    })
}

export async function getSource(id: string): Promise<SourceRow | null> {
  const [row] = await db.select().from(callSource).where(eq(callSource.id, id)).limit(1)
  return row ?? null
}

export async function follow(userId: string, sourceId: string): Promise<void> {
  await db.insert(callFollow).values({ userId, sourceId }).onConflictDoNothing()
}

export async function unfollow(userId: string, sourceId: string): Promise<boolean> {
  const removed = await db
    .delete(callFollow)
    .where(and(eq(callFollow.userId, userId), eq(callFollow.sourceId, sourceId)))
    .returning()
  return removed.length > 0
}

/** Who gets a channel's calls, and who muted it (their calls are still read and scored). */
export async function followers(sourceId: string): Promise<{ userId: string; muted: boolean }[]> {
  return db
    .select({ userId: callFollow.userId, muted: callFollow.muted })
    .from(callFollow)
    .where(eq(callFollow.sourceId, sourceId))
}

/** Mute or unmute a channel this user gets calls from. False if they don't follow it. */
export async function setCallerMuted(userId: string, sourceId: string, muted: boolean): Promise<boolean> {
  const rows = await db
    .update(callFollow)
    .set({ muted })
    .where(and(eq(callFollow.userId, userId), eq(callFollow.sourceId, sourceId)))
    .returning({ sourceId: callFollow.sourceId })
  return rows.length > 0
}

/** Channels this user gets calls from (the bot is an admin there). */
export async function followedSources(userId: string): Promise<SourceRow[]> {
  const rows = await db
    .select({ source: callSource })
    .from(callFollow)
    .innerJoin(callSource, eq(callSource.id, callFollow.sourceId))
    .where(eq(callFollow.userId, userId))
  return rows.map((r) => r.source)
}

export async function createCall(input: {
  userId: string
  ticket: Ticket
  via: CallRow['via']
  sourceId: string | null
  sourceTitle: string
  postedAt: Date
  priceAtCall: number | null
  tracked: boolean
}): Promise<CallRow> {
  const t = input.ticket
  const [row] = await db
    .insert(tradeCall)
    .values({
      id: randomUUID(),
      userId: input.userId,
      sourceId: input.sourceId,
      sourceTitle: input.sourceTitle,
      via: input.via,
      symbol: t.symbol,
      side: t.side,
      leverage: t.leverage,
      entryLow: t.entryLow,
      entryHigh: t.entryHigh,
      stop: t.stop,
      targets: t.targets,
      priceAtCall: input.priceAtCall,
      outcome: input.tracked ? 'open' : 'untracked',
      postedAt: input.postedAt,
    })
    .returning()
  if (!row) throw new Error('Saving the call failed')
  return row
}

export async function setBotMessage(
  id: string,
  chatId: string | null,
  messageId: number | null,
): Promise<void> {
  await db.update(tradeCall).set({ botChatId: chatId, botMessageId: messageId }).where(eq(tradeCall.id, id))
}

export async function getCall(id: string): Promise<CallRow | null> {
  const [row] = await db.select().from(tradeCall).where(eq(tradeCall.id, id)).limit(1)
  return row ?? null
}

/** Calls waiting on the glasses: armed and recent. */
export async function armedCalls(userId: string): Promise<CallRow[]> {
  return db
    .select()
    .from(tradeCall)
    .where(
      and(
        eq(tradeCall.userId, userId),
        eq(tradeCall.status, 'armed'),
        gt(tradeCall.receivedAt, new Date(Date.now() - CALLS.armedMs)),
      ),
    )
    .orderBy(desc(tradeCall.receivedAt))
    .limit(CALLS.maxOnDeck)
}

/** Move an armed call on (copied, ignored, expired). False if it was no longer armed. */
export async function settleCall(
  id: string,
  status: Exclude<CallRow['status'], 'armed'>,
  copy?: Pick<
    CallRow,
    'copyConnectionId' | 'copyVenue' | 'copyMode' | 'copyRef' | 'copyFillPrice' | 'copySize'
  >,
): Promise<CallRow | null> {
  const [row] = await db
    .update(tradeCall)
    .set({ status, ...copy })
    .where(and(eq(tradeCall.id, id), eq(tradeCall.status, 'armed')))
    .returning()
  return row ?? null
}

/** How far back a copy still gets its result card when its trade closes. */
const RESULT_WITHIN_MS = 14 * 24 * 60 * 60 * 1000

/**
 * The copied call a closed trade belongs to (R6-10's result card): the latest
 * copy on this app and coin that hasn't had its result yet, claimed in one
 * update so the card goes out once, whichever fill gets here first.
 */
export async function claimCallResult(
  userId: string,
  connectionId: string,
  symbol: string,
  /** The side the closing fill ends: a sell closes a long, a buy a short. */
  side: 'long' | 'short',
): Promise<{ call: CallRow; copiedAt: Date | null } | null> {
  const [candidate] = await db
    .select()
    .from(tradeCall)
    .where(
      and(
        eq(tradeCall.userId, userId),
        eq(tradeCall.status, 'copied'),
        eq(tradeCall.copyConnectionId, connectionId),
        eq(tradeCall.symbol, symbol),
        eq(tradeCall.side, side),
        isNull(tradeCall.resultAt),
        gt(tradeCall.receivedAt, new Date(Date.now() - RESULT_WITHIN_MS)),
      ),
    )
    .orderBy(desc(tradeCall.receivedAt))
    .limit(1)
  if (!candidate) return null
  const [call] = await db
    .update(tradeCall)
    .set({ resultAt: new Date() })
    .where(and(eq(tradeCall.id, candidate.id), isNull(tradeCall.resultAt)))
    .returning()
  if (!call) return null
  const [copied] = await db
    .select({ at: activity.createdAt })
    .from(activity)
    .where(and(eq(activity.userId, userId), sql`${activity.detail}->>'callId' = ${call.id}`))
    .orderBy(desc(activity.createdAt))
    .limit(1)
  return { call, copiedAt: copied?.at ?? null }
}

/** Armed calls past their time on the glasses. */
export async function expireArmed(): Promise<CallRow[]> {
  const cutoff = new Date(Date.now() - CALLS.armedMs)
  const stale = await db
    .select({ id: tradeCall.id, receivedAt: tradeCall.receivedAt })
    .from(tradeCall)
    .where(eq(tradeCall.status, 'armed'))
  const ids = stale.filter((c) => c.receivedAt < cutoff).map((c) => c.id)
  if (ids.length === 0) return []
  return db.update(tradeCall).set({ status: 'expired' }).where(inArray(tradeCall.id, ids)).returning()
}

/** Calls whose outcome (first target or stop) is still being watched. */
export async function openCalls(): Promise<CallRow[]> {
  return db
    .select()
    .from(tradeCall)
    .where(
      and(eq(tradeCall.outcome, 'open'), gt(tradeCall.receivedAt, new Date(Date.now() - CALLS.trackForMs))),
    )
}

export async function setOutcome(id: string, outcome: CallOutcome): Promise<CallRow | null> {
  const [row] = await db
    .update(tradeCall)
    .set({ outcome, outcomeAt: new Date() })
    .where(and(eq(tradeCall.id, id), eq(tradeCall.outcome, 'open')))
    .returning()
  return row ?? null
}

/** Open calls past the tracking window. */
export async function expireTracking(): Promise<CallRow[]> {
  const cutoff = new Date(Date.now() - CALLS.trackForMs)
  const open = await db.select().from(tradeCall).where(eq(tradeCall.outcome, 'open'))
  const ids = open.filter((c) => c.receivedAt < cutoff).map((c) => c.id)
  if (ids.length === 0) return []
  return db
    .update(tradeCall)
    .set({ outcome: 'expired', outcomeAt: new Date() })
    .where(inArray(tradeCall.id, ids))
    .returning()
}

export function sourceUrl(row: { username: string | null } | null): string | null {
  return row?.username ? `https://t.me/${row.username}` : null
}

function toCallDto(row: CallRow, source: SourceRow | null): CallDto {
  return {
    id: row.id,
    via: row.via,
    source: { id: row.sourceId, title: row.sourceTitle, url: sourceUrl(source) },
    ticket: {
      symbol: row.symbol,
      side: row.side,
      leverage: row.leverage,
      entryLow: row.entryLow,
      entryHigh: row.entryHigh,
      stop: row.stop,
      targets: row.targets,
    },
    status: row.status,
    outcome: row.outcome,
    priceAtCall: row.priceAtCall,
    copy:
      row.copyVenue && row.copyMode
        ? { venue: row.copyVenue, mode: row.copyMode, fillPrice: row.copyFillPrice, size: row.copySize }
        : null,
    receivedAt: row.receivedAt.getTime(),
    outcomeAt: row.outcomeAt?.getTime() ?? null,
  }
}

export async function recentCalls(userId: string, limit = 30): Promise<CallDto[]> {
  const rows = await db
    .select({ call: tradeCall, source: callSource })
    .from(tradeCall)
    .leftJoin(callSource, eq(callSource.id, tradeCall.sourceId))
    .where(eq(tradeCall.userId, userId))
    .orderBy(desc(tradeCall.receivedAt))
    .limit(limit)
  return rows.map((r) => toCallDto(r.call, r.source))
}

/** Each caller's record from the calls this user received: first target before stop, or not. */
/**
 * How a resolved call ended, entry to its first target or its stop, in its
 * direction, before leverage (0.024 = +2.4%). The entry is the middle of the
 * called range, else the price when it was called. Null while it plays out.
 */
function callResult(call: {
  outcome: string
  side: 'long' | 'short'
  entryLow: number | null
  entryHigh: number | null
  priceAtCall: number | null
  stop: number | null
  targets: number[]
}): number | null {
  const exit = call.outcome === 'tp1' ? call.targets[0] : call.outcome === 'stop' ? call.stop : undefined
  const entry =
    call.entryLow !== null && call.entryHigh !== null
      ? (call.entryLow + call.entryHigh) / 2
      : (call.entryLow ?? call.entryHigh ?? call.priceAtCall)
  if (exit === undefined || exit === null || !entry || !(entry > 0)) return null
  const move = (exit - entry) / entry
  return call.side === 'long' ? move : -move
}

export async function scorecards(userId: string): Promise<ScorecardDto[]> {
  const [rows, follows] = await Promise.all([
    db
      .select({ call: tradeCall, source: callSource })
      .from(tradeCall)
      .leftJoin(callSource, eq(callSource.id, tradeCall.sourceId))
      .where(eq(tradeCall.userId, userId)),
    db
      .select({ sourceId: callFollow.sourceId, muted: callFollow.muted })
      .from(callFollow)
      .where(eq(callFollow.userId, userId)),
  ])
  const followed = new Map(follows.map((f) => [f.sourceId, f.muted]))
  const cards = new Map<string, ScorecardDto>()
  const results = new Map<string, number[]>()
  for (const { call, source } of rows) {
    const key = call.sourceId ?? `title:${call.sourceTitle}`
    const card = cards.get(key) ?? {
      sourceId: key,
      title: source?.title ?? call.sourceTitle,
      url: sourceUrl(source),
      calls: 0,
      hits: 0,
      stops: 0,
      open: 0,
      hitRate: null,
      lastCallAt: 0,
      canMute: call.sourceId !== null && followed.has(call.sourceId),
      muted: call.sourceId !== null && followed.get(call.sourceId) === true,
      avgResult: null,
      // Only a channel the bot reads (its admin) can send calls by itself.
      canFollow: call.sourceId !== null && source?.botAdmin === true && !followed.has(call.sourceId),
    }
    card.calls += 1
    if (call.outcome === 'tp1') card.hits += 1
    if (call.outcome === 'stop') card.stops += 1
    if (call.outcome === 'open') card.open += 1
    card.lastCallAt = Math.max(card.lastCallAt, call.receivedAt.getTime())
    cards.set(key, card)
    const result = callResult(call)
    if (result !== null) results.set(key, [...(results.get(key) ?? []), result])
  }
  return [...cards.values()]
    .map((c) => {
      const r = results.get(c.sourceId) ?? []
      return {
        ...c,
        hitRate: c.hits + c.stops > 0 ? c.hits / (c.hits + c.stops) : null,
        avgResult: r.length ? r.reduce((sum, v) => sum + v, 0) / r.length : null,
      }
    })
    .sort((a, b) => b.lastCallAt - a.lastCallAt)
}
