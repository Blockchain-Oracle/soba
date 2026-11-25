import type { Mode, VenueId } from '@soba/core'
import { createConnection, liveConnections, revokeConnection, vacateSlot } from '../connections/repo'
import { db } from '../db/client'
import { user } from '../db/schema'
import { env } from '../env'
import { DEMO_EMAIL, DEMO_USER_ID } from './constants'

/**
 * Make sure the demo owner exists and watches exactly the accounts set in the
 * environment (DEMO_HYPERLIQUID, DEMO_POLYMARKET). Safe to run on every boot:
 * unchanged accounts keep their recorded history.
 */
export async function seedDemo(): Promise<void> {
  await db
    .insert(user)
    .values({ id: DEMO_USER_ID, name: 'Sōba demo', email: DEMO_EMAIL, emailVerified: true })
    .onConflictDoNothing()

  const wanted: { venue: VenueId; mode: Mode; accountRef: string }[] = []
  if (env.DEMO_HYPERLIQUID)
    wanted.push({ venue: 'hyperliquid', mode: 'live', accountRef: env.DEMO_HYPERLIQUID })
  if (env.DEMO_POLYMARKET) wanted.push({ venue: 'polymarket', mode: 'live', accountRef: env.DEMO_POLYMARKET })

  const existing = await liveConnections(DEMO_USER_ID)
  for (const w of wanted) {
    const same = existing.find(
      (c) => c.venue === w.venue && c.mode === w.mode && c.accountRef === w.accountRef,
    )
    if (same) continue
    await vacateSlot(DEMO_USER_ID, w.venue, w.mode)
    await createConnection({
      userId: DEMO_USER_ID,
      venue: w.venue,
      mode: w.mode,
      accountRef: w.accountRef,
      secretId: null,
      status: 'active',
      meta: { demo: true },
    })
  }
  for (const c of existing) {
    if (!wanted.some((w) => w.venue === c.venue && w.mode === c.mode && w.accountRef === c.accountRef)) {
      await revokeConnection(c)
    }
  }
}
