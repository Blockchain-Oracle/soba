import { randomBytes } from 'node:crypto'
import { CALLS } from '@soba/core'
import { and, eq, gt, lt } from 'drizzle-orm'
import { db } from '../db/client'
import { telegramLink, telegramLinkCode, user } from '../db/schema'

/** Telegram accounts linked to Sōba users, and the one-time codes that link them. */

export type TelegramLinkRow = typeof telegramLink.$inferSelect

/** A code for `t.me/<bot>?start=<code>`: base64url (Telegram allows A-Z a-z 0-9 _ -, up to 64). */
export async function createLinkCode(userId: string): Promise<string> {
  await db.delete(telegramLinkCode).where(lt(telegramLinkCode.expiresAt, new Date()))
  const code = randomBytes(18).toString('base64url')
  await db
    .insert(telegramLinkCode)
    .values({ code, userId, expiresAt: new Date(Date.now() + CALLS.linkCodeTtlMs) })
  return code
}

/** The user the code belongs to, once: the code is deleted as it is used. */
export async function consumeLinkCode(code: string): Promise<string | null> {
  const [row] = await db
    .delete(telegramLinkCode)
    .where(and(eq(telegramLinkCode.code, code), gt(telegramLinkCode.expiresAt, new Date())))
    .returning({ userId: telegramLinkCode.userId })
  return row?.userId ?? null
}

/** Link (or move) a Telegram account to a user. A Telegram account belongs to one Sōba user at a time. */
export async function linkTelegram(
  userId: string,
  tg: { telegramUserId: string; chatId: string; username: string | null; name: string },
): Promise<TelegramLinkRow> {
  await db.delete(telegramLink).where(eq(telegramLink.telegramUserId, tg.telegramUserId))
  const [row] = await db
    .insert(telegramLink)
    .values({ userId, ...tg })
    .onConflictDoUpdate({
      target: telegramLink.userId,
      set: { ...tg, linkedAt: new Date(), consentAt: null },
    })
    .returning()
  if (!row) throw new Error('Linking failed')
  return row
}

export async function linkForUser(userId: string): Promise<TelegramLinkRow | null> {
  const [row] = await db.select().from(telegramLink).where(eq(telegramLink.userId, userId)).limit(1)
  return row ?? null
}

export async function linkForTelegramUser(telegramUserId: string): Promise<TelegramLinkRow | null> {
  const [row] = await db
    .select()
    .from(telegramLink)
    .where(eq(telegramLink.telegramUserId, telegramUserId))
    .limit(1)
  return row ?? null
}

export async function allLinks(): Promise<TelegramLinkRow[]> {
  return db.select().from(telegramLink)
}

export async function updateLink(
  userId: string,
  patch: Partial<
    Pick<
      TelegramLinkRow,
      'consentAt' | 'receipts' | 'alerts' | 'dailySummary' | 'summaryHour' | 'timeZone' | 'lastSummaryOn'
    >
  >,
): Promise<TelegramLinkRow | null> {
  const [row] = await db.update(telegramLink).set(patch).where(eq(telegramLink.userId, userId)).returning()
  return row ?? null
}

export async function unlinkTelegram(userId: string): Promise<boolean> {
  const removed = await db.delete(telegramLink).where(eq(telegramLink.userId, userId)).returning()
  return removed.length > 0
}

/** A demo account (an anonymous guest), as opposed to a member. */
export async function isAnonymousUser(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ anonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  return row?.anonymous === true
}
