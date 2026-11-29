import { and, eq, sql } from 'drizzle-orm'
import { liveConnections } from '../connections/repo'
import { db } from '../db/client'
import { connection, contact, telegramLink, user, watchItem } from '../db/schema'
import { dropLive, peekLive } from '../live/user-live'
import { setViewMode } from '../settings'
import { moveGuestShortcuts } from '../shortcuts/repo'
import { send as sendTelegram } from '../telegram/api'
import { claimDemoHyperliquid } from './hyperliquid'
import { claimDemoWallet } from './wallet'

/**
 * Signing up keeps the demo account. Everything the visitor had moves to the
 * new account before the guest is deleted: their own Hyperliquid Testnet
 * and the Sōba demo wallet (keys re-sealed for the new owner), the lent exchange seats, shortcuts and
 * the watchlist, and they land in Demo where it all is. Where the member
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
  // A demo account Sōba made for a Telegram chat or a pair of glasses reaches a browser only
  // through a link, which anyone could pass on: signing up from it keeps the test money, never
  // the chat or the shortcuts, so a forwarded link can't plant either in someone's account.
  const passedOn = await madeForDevice(guestId)
  if (!passedOn) await step('shortcuts', () => moveGuestShortcuts(guestId, userId))
  await step('hyperliquid', () => claimDemoHyperliquid(guestId, userId))
  await step('wallet', () => claimDemoWallet(guestId, userId))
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
  await step('contacts', async () => {
    // The demo wallet's contacts (Sōba house) come along, so the glasses still offer a send;
    // a member who already keeps contacts keeps only theirs.
    const [mine] = await db
      .select({ id: contact.id })
      .from(contact)
      .where(eq(contact.userId, userId))
      .limit(1)
    if (!mine) await db.update(contact).set({ userId }).where(eq(contact.userId, guestId))
  })
  await step('watchlist', async () => {
    const items = await db.select().from(watchItem).where(eq(watchItem.userId, guestId))
    if (items.length)
      await db
        .insert(watchItem)
        .values(items.map((item) => ({ ...item, id: crypto.randomUUID(), userId })))
        .onConflictDoNothing()
  })
  await step('telegram', async () => {
    const [chat] = await db.select().from(telegramLink).where(eq(telegramLink.userId, guestId)).limit(1)
    if (!chat) return
    if (passedOn) {
      // Ask the chat to link itself from the account it wants: the website's link code, its own tap.
      await sendTelegram(
        chat.chatId,
        'Your demo was signed up on the website. To bring this chat along, open Settings → Telegram there and tap Open Telegram.',
      ).catch(() => {})
      return
    }
    // The demo's chat becomes the member's, unless they already have one linked.
    const [mine] = await db.select().from(telegramLink).where(eq(telegramLink.userId, userId)).limit(1)
    if (!mine) await db.update(telegramLink).set({ userId }).where(eq(telegramLink.userId, guestId))
  })
  await step('view', () => setViewMode(userId, 'test'))
  // The guest is deleted next: stop its engine. The member's picks everything up now.
  dropLive(guestId)
  await peekLive(userId)?.modeChanged()
}

/** A guest Sōba made itself for glasses or a chat (`createGuest`), not by a browser's own anonymous sign-in. */
async function madeForDevice(guestId: string): Promise<boolean> {
  const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, guestId)).limit(1)
  return row?.email.startsWith('guest-') ?? false
}
