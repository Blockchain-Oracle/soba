import { randomUUID } from 'node:crypto'
import type { PriceAlert, WatchCandidate, WatchItem } from '@soba/core'
import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import { db } from '../db/client'
import { priceAlert, watchItem } from '../db/schema'

/** The watchlist and its one-time price alerts, as the website and the glasses see them. */

type ItemRow = typeof watchItem.$inferSelect
type AlertRow = typeof priceAlert.$inferSelect

function toAlert(row: AlertRow): PriceAlert {
  return {
    id: row.id,
    direction: row.direction,
    value: row.value,
    firedAt: row.firedAt?.getTime() ?? null,
  }
}

function toItem(row: ItemRow, alerts: AlertRow[]): WatchItem {
  const mine = alerts.filter((a) => a.watchItemId === row.id).map(toAlert)
  if (row.kind === 'coin') return { id: row.id, kind: 'coin', symbol: row.ref, alerts: mine }
  return {
    id: row.id,
    kind: 'market',
    tokenId: row.ref,
    outcome: row.outcome ?? 'Yes',
    title: row.title ?? 'Market',
    url: row.url ?? 'https://polymarket.com',
    icon: row.icon,
    endsAt: row.endsAt?.getTime() ?? null,
    alerts: mine,
  }
}

/** Oldest first: the order the user added them, which is the order on the glasses. */
export async function listWatchlist(userId: string): Promise<WatchItem[]> {
  const items = await db
    .select()
    .from(watchItem)
    .where(eq(watchItem.userId, userId))
    .orderBy(asc(watchItem.createdAt))
  if (items.length === 0) return []
  const alerts = await db
    .select()
    .from(priceAlert)
    .where(
      inArray(
        priceAlert.watchItemId,
        items.map((i) => i.id),
      ),
    )
    .orderBy(asc(priceAlert.createdAt))
  return items.map((row) => toItem(row, alerts))
}

/** Adds the item, or returns the one already there (watching twice means nothing new). */
export async function addWatchItem(userId: string, candidate: WatchCandidate): Promise<void> {
  const base = { id: randomUUID(), userId }
  const values =
    candidate.kind === 'coin'
      ? { ...base, kind: 'coin' as const, ref: candidate.symbol }
      : {
          ...base,
          kind: 'market' as const,
          ref: candidate.tokenId,
          outcome: candidate.outcome,
          title: candidate.title,
          url: candidate.url,
          icon: candidate.icon,
          endsAt: candidate.endsAt === null ? null : new Date(candidate.endsAt),
        }
  await db.insert(watchItem).values(values).onConflictDoNothing()
}

export async function removeWatchItem(userId: string, id: string): Promise<boolean> {
  const removed = await db
    .delete(watchItem)
    .where(and(eq(watchItem.userId, userId), eq(watchItem.id, id)))
    .returning({ id: watchItem.id })
  return removed.length > 0
}

export async function addPriceAlert(
  userId: string,
  watchItemId: string,
  direction: 'above' | 'below',
  value: number,
): Promise<void> {
  await db.insert(priceAlert).values({ id: randomUUID(), userId, watchItemId, direction, value })
}

export async function removePriceAlert(userId: string, id: string): Promise<boolean> {
  const removed = await db
    .delete(priceAlert)
    .where(and(eq(priceAlert.userId, userId), eq(priceAlert.id, id)))
    .returning({ id: priceAlert.id })
  return removed.length > 0
}

/** Turn a fired alert back on, with its direction re-read against today's price. */
export async function rearmPriceAlert(
  userId: string,
  id: string,
  direction: 'above' | 'below',
): Promise<boolean> {
  const updated = await db
    .update(priceAlert)
    .set({ firedAt: null, direction })
    .where(and(eq(priceAlert.userId, userId), eq(priceAlert.id, id)))
    .returning({ id: priceAlert.id })
  return updated.length > 0
}

/** Mark it fired, only if it hadn't already (two tabs or a restart can't fire it twice). */
export async function markPriceAlertFired(id: string, at: number): Promise<boolean> {
  const updated = await db
    .update(priceAlert)
    .set({ firedAt: new Date(at) })
    .where(and(eq(priceAlert.id, id), isNull(priceAlert.firedAt)))
    .returning({ id: priceAlert.id })
  return updated.length > 0
}
