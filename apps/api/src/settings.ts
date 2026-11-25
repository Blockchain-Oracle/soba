import { ALERTS, type GlassesSettings, type Mode, readGlassesSettings } from '@soba/core'
import { eq } from 'drizzle-orm'
import { db } from './db/client'
import { userSettings } from './db/schema'

/** Live or Practice: what this user's website and glasses show. New users start in Live. */
export async function getViewMode(userId: string): Promise<Mode> {
  const [row] = await db
    .select({ viewMode: userSettings.viewMode })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1)
  return row?.viewMode ?? 'live'
}

export async function setViewMode(userId: string, viewMode: Mode): Promise<void> {
  await db
    .insert(userSettings)
    .values({ userId, viewMode })
    .onConflictDoUpdate({ target: userSettings.userId, set: { viewMode } })
}

export interface AlertPrefs {
  settings: GlassesSettings
  /** Epoch ms, or null when alerts are on. A time in the past counts as on. */
  mutedUntil: number | null
}

/** Alert rules, action sizes and mute, with defaults for anything never set. */
export async function getAlertPrefs(userId: string): Promise<AlertPrefs> {
  const [row] = await db
    .select({ glasses: userSettings.glasses, mutedUntil: userSettings.alertsMutedUntil })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1)
  const until = row?.mutedUntil?.getTime() ?? null
  return {
    settings: readGlassesSettings(row?.glasses),
    mutedUntil: until !== null && until > Date.now() ? until : null,
  }
}

export async function setGlassesSettings(userId: string, settings: GlassesSettings): Promise<void> {
  await db
    .insert(userSettings)
    .values({ userId, glasses: settings })
    .onConflictDoUpdate({ target: userSettings.userId, set: { glasses: settings } })
}

/** Mute for ALERTS.muteMs from now (again: it restarts the 15 minutes), or unmute. */
export async function setMuted(userId: string, on: boolean): Promise<number | null> {
  const until = on ? new Date(Date.now() + ALERTS.muteMs) : null
  await db
    .insert(userSettings)
    .values({ userId, alertsMutedUntil: until })
    .onConflictDoUpdate({ target: userSettings.userId, set: { alertsMutedUntil: until } })
  return until?.getTime() ?? null
}
