import { randomUUID } from 'node:crypto'
import {
  SHORTCUTS,
  type Shortcut,
  type ShortcutRule,
  ShortcutRuleSchema,
  type ShortcutSource,
  starterShortcuts,
} from '@soba/core'
import { and, asc, count, eq, isNull, ne, or } from 'drizzle-orm'
import { db } from '../db/client'
import { shortcut, user, userSettings } from '../db/schema'
import { getAlertPrefs } from '../settings'

/**
 * Shortcuts as stored: one row per rule, `rule` checked against the shared
 * model on every read (a row that no longer parses is skipped, not shown
 * half-broken) and every write.
 */

type Row = typeof shortcut.$inferSelect

function toShortcut(row: Row): Shortcut | null {
  const parsed = ShortcutRuleSchema.safeParse({ ...row.rule, name: row.name })
  if (!parsed.success) {
    console.warn(`[shortcuts] ${row.id} doesn't parse: ${parsed.error.issues[0]?.message ?? 'invalid'}`)
    return null
  }
  return {
    ...parsed.data,
    id: row.id,
    on: row.on,
    source: row.source as ShortcutSource,
    createdAt: row.createdAt.getTime(),
    firedAt: row.firedAt?.getTime() ?? null,
  }
}

const ruleColumn = (rule: ShortcutRule) => ({
  when: rule.when,
  do: rule.do,
  repeat: rule.repeat,
  cooldownMin: rule.cooldownMin,
  askOn: rule.askOn,
})

/**
 * The first time a user's shortcuts are read: today's alert settings become
 * starter shortcuts that notify. Claimed with one conditional update, so the
 * website and the engine reading at the same moment seed once.
 */
async function seedOnce(userId: string): Promise<void> {
  await db.insert(userSettings).values({ userId }).onConflictDoNothing()
  const claimed = await db
    .update(userSettings)
    .set({ shortcutsSeededAt: new Date() })
    .where(and(eq(userSettings.userId, userId), isNull(userSettings.shortcutsSeededAt)))
    .returning({ userId: userSettings.userId })
  if (claimed.length === 0) return
  const { settings } = await getAlertPrefs(userId)
  const starters = starterShortcuts(settings.alerts)
  // A millisecond apart, so they list in this order (near liquidation first).
  const at = Date.now()
  await db.insert(shortcut).values(
    starters.map(({ on, ...rule }, i) => ({
      id: randomUUID(),
      userId,
      name: rule.name,
      rule: ruleColumn(rule),
      on,
      source: 'starter',
      createdAt: new Date(at + i),
    })),
  )
}

export async function listShortcuts(userId: string): Promise<Shortcut[]> {
  await seedOnce(userId)
  const rows = await db
    .select()
    .from(shortcut)
    .where(eq(shortcut.userId, userId))
    .orderBy(asc(shortcut.createdAt), asc(shortcut.id))
  return rows.flatMap((row) => toShortcut(row) ?? [])
}

export class ShortcutLimitError extends Error {
  constructor() {
    super(`You can keep up to ${SHORTCUTS.maxPerUser} shortcuts`)
  }
}

export async function createShortcut(
  userId: string,
  rule: ShortcutRule,
  source: ShortcutSource,
  on = true,
): Promise<Shortcut> {
  await seedOnce(userId)
  const [held] = await db.select({ n: count() }).from(shortcut).where(eq(shortcut.userId, userId))
  if ((held?.n ?? 0) >= SHORTCUTS.maxPerUser) throw new ShortcutLimitError()
  const checked = ShortcutRuleSchema.parse(rule)
  const [row] = await db
    .insert(shortcut)
    .values({ id: randomUUID(), userId, name: checked.name, rule: ruleColumn(checked), on, source })
    .returning()
  const made = row ? toShortcut(row) : null
  if (!made) throw new Error('The shortcut could not be saved')
  return made
}

/** Switch on or off, and/or replace the rule (the website's editor, voice). */
export async function updateShortcut(
  userId: string,
  id: string,
  patch: { on?: boolean; rule?: ShortcutRule },
): Promise<Shortcut | null> {
  const checked = patch.rule ? ShortcutRuleSchema.parse(patch.rule) : null
  const [row] = await db
    .update(shortcut)
    .set({
      ...(patch.on !== undefined ? { on: patch.on } : {}),
      ...(checked ? { name: checked.name, rule: ruleColumn(checked) } : {}),
    })
    .where(and(eq(shortcut.userId, userId), eq(shortcut.id, id)))
    .returning()
  return row ? toShortcut(row) : null
}

export async function deleteShortcut(userId: string, id: string): Promise<boolean> {
  const removed = await db
    .delete(shortcut)
    .where(and(eq(shortcut.userId, userId), eq(shortcut.id, id)))
    .returning({ id: shortcut.id })
  return removed.length > 0
}

/** It fired: remember when, and switch a once-only shortcut off. */
export async function markShortcutFired(id: string, at: number, switchOff: boolean): Promise<void> {
  await db
    .update(shortcut)
    .set({ firedAt: new Date(at), ...(switchOff ? { on: false } : {}) })
    .where(eq(shortcut.id, id))
}

/**
 * Users with at least one shortcut switched on: the watcher keeps their engine
 * running. Never sandbox guests: their page keeps their engine awake while
 * they play, and an abandoned guest must be free to sleep until it's deleted.
 */
export async function usersWithArmedShortcuts(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ userId: shortcut.userId })
    .from(shortcut)
    .innerJoin(user, eq(user.id, shortcut.userId))
    .where(and(eq(shortcut.on, true), or(isNull(user.isAnonymous), eq(user.isAnonymous, false))))
  return rows.map((r) => r.userId)
}

/**
 * A sandbox guest signed up: the shortcuts they made carry over (the starter
 * set doesn't: the new account gets its own). Up to the new account's limit.
 */
export async function moveGuestShortcuts(guestId: string, userId: string): Promise<number> {
  const [owned] = await db.select({ n: count() }).from(shortcut).where(eq(shortcut.userId, userId))
  const room = Math.max(0, SHORTCUTS.maxPerUser - Number(owned?.n ?? 0))
  if (room === 0) return 0
  const made = await db
    .select({ id: shortcut.id })
    .from(shortcut)
    .where(and(eq(shortcut.userId, guestId), ne(shortcut.source, 'starter')))
    .orderBy(asc(shortcut.createdAt))
    .limit(room)
  for (const row of made) await db.update(shortcut).set({ userId }).where(eq(shortcut.id, row.id))
  return made.length
}
