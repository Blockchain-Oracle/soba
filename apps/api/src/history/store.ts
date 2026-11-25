import { and, asc, gte, inArray } from 'drizzle-orm'
import { db } from '../db/client'
import { valueSnapshot } from '../db/schema'

export interface RecordedValue {
  connectionId: string
  at: number
  valueUsd: number | null
  pnlUsd: number
}

/** Save one value point. Points are bucketed by the caller, so a repeat in the same bucket overwrites. */
export async function recordValue(point: RecordedValue): Promise<void> {
  const values = {
    connectionId: point.connectionId,
    at: new Date(point.at),
    valueUsd: point.valueUsd,
    pnlUsd: point.pnlUsd,
  }
  await db
    .insert(valueSnapshot)
    .values(values)
    .onConflictDoUpdate({
      target: [valueSnapshot.connectionId, valueSnapshot.at],
      set: { valueUsd: values.valueUsd, pnlUsd: values.pnlUsd },
    })
}

/** Recorded points for these connections since `from`, oldest first. */
export async function readValues(connectionIds: string[], from: number): Promise<RecordedValue[]> {
  if (connectionIds.length === 0) return []
  const rows = await db
    .select()
    .from(valueSnapshot)
    .where(and(inArray(valueSnapshot.connectionId, connectionIds), gte(valueSnapshot.at, new Date(from))))
    .orderBy(asc(valueSnapshot.at))
  return rows.map((row) => ({
    connectionId: row.connectionId,
    at: row.at.getTime(),
    valueUsd: row.valueUsd,
    pnlUsd: row.pnlUsd,
  }))
}
