import { createHash } from 'node:crypto'
import type { VenueId } from '@soba/core'
import { eq } from 'drizzle-orm'
import { privateKeyToAccount } from 'viem/accounts'
import { z } from 'zod'
import { createConnection, liveConnections, revokeConnection, vacateSlot } from '../connections/repo'
import { db } from '../db/client'
import { connection, user } from '../db/schema'
import { env } from '../env'
import { readSecret, storeSecret } from '../vault'

/**
 * Try: the practice logins Sōba lends
 * a visitor, so they can use every feature with nothing of their own. They
 * belong to system users nobody can sign in as:
 * - `soba-house` holds the shared ones (Binance Demo: one account for all);
 * - `soba-house-1`… are seats, one visitor at a time each: that seat's own
 *   Bybit Demo, OKX Demo and Hyperliquid Testnet logins.
 * The keys come from Coolify secrets (env), live in the vault, and never
 * leave the server; a visitor's own login rows only point at them.
 */
export const TRY = {
  houseUser: 'soba-house',
  /** Seats are numbered from 1: `soba-house-1`. */
  seatUser: (n: number) => `soba-house-${n}`,
  /** Bybit allows 5 subaccounts plus the main account: at most 6 seats. */
  maxSeats: 6,
  /** A visitor's seat goes back after this long without use (an open tab or lens keeps it every 5 min). */
  idleMs: 12 * 60_000,
  /** How often returned seats are looked for and cleaned. */
  sweepEveryMs: 60_000,
  /** What the visitor's login is called in Sōba. */
  label: 'Practice account lent by Sōba',
  emailDomain: 'house.soba.invalid',
} as const

export function isHouseUser(id: string): boolean {
  return id === TRY.houseUser || id.startsWith(`${TRY.houseUser}-`)
}

export function isHouseEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${TRY.emailDomain}`)
}

const Cex = z.object({
  apiKey: z.string().min(8),
  secret: z.string().min(8),
  passphrase: z.string().optional(),
})
const parse = <T>(raw: string | undefined, schema: z.ZodType<T>, name: string): T | undefined => {
  if (!raw) return undefined
  try {
    const out = schema.safeParse(JSON.parse(raw))
    if (out.success) return out.data
  } catch {}
  // The value is a secret: only its name is ever said.
  console.warn(`[try] ${name} isn't valid JSON of the expected shape; ignored`)
  return undefined
}

/** One login a house user should hold. `fingerprint` tells a new key from the one stored (never the key). */
interface Wanted {
  userId: string
  venue: VenueId
  accountRef: string
  secret: string
  fingerprint: string
  meta: Record<string, unknown>
}

const fingerprintOf = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16)

function wanted(): Wanted[] {
  const out: Wanted[] = []
  const binance = parse(env.TRY_BINANCE_DEMO, Cex, 'TRY_BINANCE_DEMO')
  if (binance)
    out.push({
      userId: TRY.houseUser,
      venue: 'binance',
      accountRef: 'Sōba practice · shared',
      secret: JSON.stringify(binance),
      fingerprint: fingerprintOf(binance.apiKey),
      meta: { spot: true, shared: true },
    })
  const seats = <T>(list: T[] | undefined) => (list ?? []).slice(0, TRY.maxSeats)
  seats(parse(env.TRY_BYBIT_DEMO, z.array(Cex), 'TRY_BYBIT_DEMO')).forEach((key, i) => {
    out.push({
      userId: TRY.seatUser(i + 1),
      venue: 'bybit',
      accountRef: `Sōba practice · seat ${i + 1}`,
      secret: JSON.stringify(key),
      fingerprint: fingerprintOf(key.apiKey),
      meta: { spot: true },
    })
  })
  seats(parse(env.TRY_OKX_DEMO, z.array(Cex), 'TRY_OKX_DEMO')).forEach((key, i) => {
    out.push({
      userId: TRY.seatUser(i + 1),
      venue: 'okx',
      accountRef: `Sōba practice · seat ${i + 1}`,
      secret: JSON.stringify(key),
      fingerprint: fingerprintOf(key.apiKey),
      meta: { spot: true, okxRegion: 'global' },
    })
  })
  seats(
    parse(env.TRY_HL_WALLETS, z.array(z.string().regex(/^0x[0-9a-fA-F]{64}$/)), 'TRY_HL_WALLETS'),
  ).forEach((key, i) => {
    // A Testnet wallet whose own key trades: no agent to approve.
    const address = privateKeyToAccount(key as `0x${string}`).address.toLowerCase()
    out.push({
      userId: TRY.seatUser(i + 1),
      venue: 'hyperliquid',
      accountRef: address,
      secret: key,
      fingerprint: fingerprintOf(address),
      meta: { agentAddress: address },
    })
  })
  return out
}

/**
 * Make sure the house users hold exactly the logins set in the environment.
 * Safe on every boot: an unchanged key keeps its login; a changed one replaces it.
 */
export async function seedHouse(): Promise<{ seats: number; shared: number }> {
  const want = wanted()
  const users = [TRY.houseUser, ...Array.from({ length: TRY.maxSeats }, (_, i) => TRY.seatUser(i + 1))]
  for (const id of users)
    await db
      .insert(user)
      .values({ id, name: 'Sōba practice', email: `${id}@${TRY.emailDomain}`, emailVerified: true })
      .onConflictDoNothing()
  for (const id of users) {
    const existing = await liveConnections(id)
    const mine = want.filter((w) => w.userId === id)
    for (const w of mine) {
      const same = existing.find(
        (c) =>
          c.venue === w.venue &&
          c.mode === 'test' &&
          c.meta.fingerprint === w.fingerprint &&
          c.accountRef === w.accountRef,
      )
      if (same) continue
      await vacateSlot(id, w.venue, 'test')
      const secretId = await storeSecret(id, w.secret)
      await createConnection({
        userId: id,
        venue: w.venue,
        mode: 'test',
        accountRef: w.accountRef,
        secretId,
        label: TRY.label,
        status: 'active',
        meta: { ...w.meta, houseLogin: true, fingerprint: w.fingerprint },
      })
    }
    for (const c of existing)
      if (!mine.some((w) => w.venue === c.venue && c.meta.fingerprint === w.fingerprint))
        await revokeConnection(c)
  }
  const seats = new Set(want.filter((w) => w.userId !== TRY.houseUser).map((w) => w.userId)).size
  return { seats, shared: want.filter((w) => w.userId === TRY.houseUser).length }
}

/**
 * The key behind a visitor's lent login, read on the server for its watch
 * only: the login must still belong to a house user, and be active.
 */
export async function houseSecret(ref: { user: string; connection: string }): Promise<string | null> {
  if (!isHouseUser(ref.user)) return null
  const [row] = await db.select().from(connection).where(eq(connection.id, ref.connection)).limit(1)
  if (!row || row.userId !== ref.user || row.status !== 'active' || !row.secretId) return null
  return readSecret(ref.user, row.secretId)
}
