import { and, eq, inArray, sql } from 'drizzle-orm'
import { liveConnections } from '../connections/repo'
import { db } from '../db/client'
import { connection, telegramLink, watchItem } from '../db/schema'
import { dropLive, peekLive } from '../live/user-live'
import { setViewMode } from '../settings'
import { moveGuestShortcuts } from '../shortcuts/repo'
import { deleteSecret, readSecret, storeSecret } from '../vault'
import { claimDemoHyperliquid } from './hyperliquid'

/**
 * Signing up keeps the demo account. Everything the visitor had moves to the
 * new account before the guest is deleted: their own Hyperliquid Testnet
 * (keys re-sealed for the new owner), the lent exchange seats, any app they
 * connected themselves (re-sealed too), shortcuts and the watchlist, and they
 * land in Demo where it all is. Where the member
 * already has their own Demo login for an app, theirs wins and the lent one
 * goes back. Each step stands alone, so one failure never loses the rest.
 */
export async function claimDemo(guestId: string, userId: string): Promise<void> {
  if (guestId === userId) return
  const step = async (name: string, run: () => Promise<unknown>) => {
    try {
      await run()
    } catch (error) {
      console.warn(`[demo] keeping the demo account: ${name} failed: ${String(error).slice(0, 160)}`)
    }
  }
  await step('shortcuts', () => moveGuestShortcuts(guestId, userId))
  await step('hyperliquid', () => claimDemoHyperliquid(guestId, userId))
  await step('seats', async () => {
    const mine = new Set(
      (await liveConnections(userId)).filter((row) => row.mode === 'test').map((row) => row.venue),
    )
    const lent = await db
      .select()
      .from(connection)
      .where(and(eq(connection.userId, guestId), sql`jsonb_typeof(${connection.meta}->'house') = 'object'`))
    for (const row of lent)
      if (!mine.has(row.venue)) await db.update(connection).set({ userId }).where(eq(connection.id, row.id))
  })
  await step('own apps', () => moveOwnConnections(guestId, userId))
  await step('watchlist', async () => {
    const items = await db.select().from(watchItem).where(eq(watchItem.userId, guestId))
    if (items.length)
      await db
        .insert(watchItem)
        .values(items.map((item) => ({ ...item, id: crypto.randomUUID(), userId })))
        .onConflictDoNothing()
  })
  await step('telegram', async () => {
    // The demo's chat becomes the member's, unless they already have one linked.
    const [mine] = await db.select().from(telegramLink).where(eq(telegramLink.userId, userId)).limit(1)
    if (!mine) await db.update(telegramLink).set({ userId }).where(eq(telegramLink.userId, guestId))
  })
  await step('view', () => setViewMode(userId, 'test'))
  // The guest is deleted next: stop its engine. The member's picks everything up now.
  dropLive(guestId)
  await peekLive(userId)?.modeChanged()
}

/**
 * Apps the visitor connected with their own keys or wallet while in the demo
 * (not a lent seat, not the demo Hyperliquid). The vault seals a secret to its
 * owner, so each is opened as the guest and sealed again for the member. A
 * member who already has that app in that world keeps theirs.
 */
async function moveOwnConnections(guestId: string, userId: string): Promise<void> {
  const taken = new Set((await liveConnections(userId)).map((row) => `${row.venue}:${row.mode}`))
  const own = await db
    .select()
    .from(connection)
    .where(
      and(
        eq(connection.userId, guestId),
        inArray(connection.status, ['active', 'error']),
        sql`jsonb_typeof(${connection.meta}->'house') is distinct from 'object'`,
        sql`(${connection.meta}->'demo') is null`,
      ),
    )
  for (const row of own) {
    if (taken.has(`${row.venue}:${row.mode}`)) continue
    const secretId = row.secretId ? await storeSecret(userId, await readSecret(guestId, row.secretId)) : null
    await db.update(connection).set({ userId, secretId }).where(eq(connection.id, row.id))
    if (row.secretId) await deleteSecret(row.secretId).catch(() => {})
    taken.add(`${row.venue}:${row.mode}`)
  }
}
