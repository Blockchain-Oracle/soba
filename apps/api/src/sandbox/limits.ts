import { and, count, eq, gt } from 'drizzle-orm'
import { db } from '../db/client'
import { user } from '../db/schema'
import { rateLimiter } from '../net/client-ip'

/** The sandbox's limits. Kept apart from the engine so auth can check them. */
export const SANDBOX = {
  /** How long a guest lives before it's deleted (with everything it made). */
  guestTtlMs: 60 * 60_000,
  /** A guest whose test money couldn't go back is kept and retried this long, then deleted anyway. */
  giveUpReturnMs: 24 * 60 * 60_000,
  /** How often expired guests are looked for. */
  sweepEveryMs: 5 * 60_000,
  /** New guests per visitor IP per hour. */
  guestsPerIpPerHour: 6,
  /** Guests alive at once, across everyone (each holds an engine while open). */
  maxActiveGuests: 300,
  /** The paper account's login: no address, no key; nothing is ever sent anywhere. */
  accountRef: 'sandbox',
  /** "What if" nudges per guest per minute (each re-checks every rule). */
  nudgesPerMinute: 120,
  /** A guest's "Add margin" step on the lens (one of Settings' choices). */
  marginStepUsd: 250,
  /** Starter shortcuts a guest begins with switched off (by name). */
  startersOff: ['Big move'] as readonly string[],
} as const

const perIp = rateLimiter(SANDBOX.guestsPerIpPerHour, 60 * 60_000)

/** Whether a new guest may be made now: per visitor, and the overall cap. Null when allowed. */
export async function guestRefused(ip: string): Promise<string | null> {
  const since = new Date(Date.now() - SANDBOX.guestTtlMs)
  const [alive] = await db
    .select({ n: count() })
    .from(user)
    .where(and(eq(user.isAnonymous, true), gt(user.createdAt, since)))
  if (Number(alive?.n ?? 0) >= SANDBOX.maxActiveGuests)
    return 'The sandbox is full right now. Try again in a few minutes.'
  if (!perIp(ip)) return 'You’ve started several sandboxes this hour. Try again later.'
  return null
}

/** Whether the guests alive now reach the overall cap (Try from glasses: no visitor address to count). */
export async function guestsFull(): Promise<boolean> {
  const since = new Date(Date.now() - SANDBOX.guestTtlMs)
  const [alive] = await db
    .select({ n: count() })
    .from(user)
    .where(and(eq(user.isAnonymous, true), gt(user.createdAt, since)))
  return Number(alive?.n ?? 0) >= SANDBOX.maxActiveGuests
}

/** A sandbox guest's session (the plugin adds `isAnonymous`; the conditional plugin list hides it from the type). */
export function isGuest(user: object): boolean {
  return (user as { isAnonymous?: boolean | null }).isAnonymous === true
}
