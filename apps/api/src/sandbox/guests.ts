import { DEFAULT_GLASSES_SETTINGS } from '@soba/core'
import { and, eq, inArray, lt, notInArray } from 'drizzle-orm'
import { createConnection } from '../connections/repo'
import { db } from '../db/client'
import { connection, telegramLink, user } from '../db/schema'
import { retireDemoHyperliquid } from '../demo/hyperliquid'
import { retireDemoWallet } from '../demo/wallet'
import { dropLive, liveFor } from '../live/user-live'
import { setGlassesSettings, setViewMode } from '../settings'
import { listShortcuts, updateShortcut } from '../shortcuts/repo'
import { send as sendTelegram } from '../telegram/api'
import { guestsInTry } from '../try/lease'
import { readPaper } from '../venues/paper/state'
import { SANDBOX } from './limits'

/**
 * Sandbox guests: a visitor to /sandbox becomes a real user with
 * no sign-up (Better Auth `anonymous`), holding one paper Hyperliquid account.
 * Everything else (the engine, the lens, Shortcuts, Activity) is the real app.
 * A guest lasts an hour; signing up keeps the shortcuts they made.
 */
/**
 * A guest's paper account, made on their first visit (and the website and
 * lens switched to it). Practice mode: it's practice money, and Live stays
 * empty. Idempotent: a returning guest keeps their account.
 */
export async function startSandbox(
  userId: string,
): Promise<{ connectionId: string; created: boolean; offsets: Record<string, number> }> {
  const [held] = await db
    .select({ id: connection.id, meta: connection.meta })
    .from(connection)
    .where(and(eq(connection.userId, userId), eq(connection.accountRef, SANDBOX.accountRef)))
    .limit(1)
  // A returning guest's "what if" moves, so the page's handles match the account.
  if (held)
    return { connectionId: held.id, created: false, offsets: readPaper(held.meta.paper)?.offsets ?? {} }
  const row = await createConnection({
    userId,
    venue: 'hyperliquid',
    mode: 'test',
    accountRef: SANDBOX.accountRef,
    secretId: null,
    label: 'Sandbox',
    // Seeded around live prices on the engine's first look (venues/paper).
    meta: { paper: null },
    status: 'active',
  })
  await setViewMode(userId, 'test')
  // The rescue story adds margin in one tap: the largest of Settings' own margin steps, so it shows.
  await setGlassesSettings(userId, {
    ...DEFAULT_GLASSES_SETTINGS,
    presets: { ...DEFAULT_GLASSES_SETTINGS.presets, marginStepUsd: SANDBOX.marginStepUsd },
  })
  // Every "what if" drag of 3% would also set off the starter "Big move" alert, an extra frame
  // in each story: it starts off here (the phone shows it off; one switch turns it on).
  for (const s of await listShortcuts(userId))
    if (s.source === 'starter' && SANDBOX.startersOff.includes(s.name))
      await updateShortcut(userId, s.id, { on: false })
  // A running engine picks the account up now (and every open tab follows the mode).
  await liveFor(userId).modeChanged()
  return { connectionId: row.id, created: true, offsets: {} }
}

/** Whether a return went through; a failure is logged and kept for the next sweep. */
async function settled(work: Promise<void>, what: string): Promise<boolean> {
  try {
    await work
    return true
  } catch (error) {
    console.warn(`[sandbox] returning ${what} failed: ${String(error).slice(0, 120)}`)
    return false
  }
}

/** Delete guests older than their hour: their rows cascade, their engines stop. Still trying: kept. */
async function sweepGuests(): Promise<number> {
  const before = new Date(Date.now() - SANDBOX.guestTtlMs)
  const trying = await guestsInTry()
  const expired = and(
    eq(user.isAnonymous, true),
    lt(user.createdAt, before),
    trying.length ? notInArray(user.id, trying) : undefined,
  )
  // A demo account's test money goes back to the house before the guest goes. If it can't be
  // returned yet, the guest (and the keys that hold the money) waits for the next sweep, for up
  // to a day.
  const ready: string[] = []
  for (const { id, createdAt } of await db
    .select({ id: user.id, createdAt: user.createdAt })
    .from(user)
    .where(expired)) {
    const returned = await Promise.all([
      settled(retireDemoHyperliquid(id), 'demo money'),
      settled(retireDemoWallet(id), 'demo wallet coins'),
    ])
    if (!returned.every(Boolean) && createdAt.getTime() > Date.now() - SANDBOX.giveUpReturnMs) continue
    ready.push(id)
    // A linked chat hears it from Sōba, not from silence.
    const [chat] = await db.select().from(telegramLink).where(eq(telegramLink.userId, id)).limit(1)
    if (chat)
      await sendTelegram(
        chat.chatId,
        'Your Sōba demo account has ended. Start a new one any time at usesoba.xyz/try, or sign up to keep one.',
      ).catch(() => {})
  }
  if (ready.length === 0) return 0
  const gone = await db
    .delete(user)
    .where(and(expired, inArray(user.id, ready)))
    .returning({ id: user.id })
  for (const { id } of gone) dropLive(id)
  return gone.length
}

export function startGuestSweeper(): void {
  const run = () =>
    void sweepGuests()
      .then((n) => {
        if (n) console.log(`[sandbox] removed ${n} guest${n === 1 ? '' : 's'}`)
      })
      .catch((error) => console.warn(`[sandbox] sweep failed: ${String(error).slice(0, 120)}`))
  run()
  setInterval(run, SANDBOX.sweepEveryMs).unref()
}
