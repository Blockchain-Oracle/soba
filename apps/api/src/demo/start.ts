import type { VenueId } from '@soba/core'
import { liveConnections } from '../connections/repo'
import { peekLive } from '../live/user-live'
import { startTry, type TryStatus } from '../try/lease'
import { demoHyperliquidReady, provisionDemoHyperliquid } from './hyperliquid'

export interface DemoStatus extends TryStatus {
  /** Their own Hyperliquid Testnet: ready, or why not (a busy house, a slow chain). */
  hyperliquid: { ready: true } | { ready: false; reason: string } | null
}

/**
 * Fill this user's Demo world, guest or member: the exchange demo seats Sōba
 * lends (Bybit, shared Binance) and a Hyperliquid Testnet account of their own,
 * funded by Sōba. Safe to call again; it never touches Real, and only a guest's
 * view is switched to Demo (a member chose where they are).
 */
export async function startDemo(userId: string, opts: { guest: boolean }): Promise<DemoStatus> {
  const [lent, hl] = await Promise.all([
    startTry(userId, { switchView: opts.guest }),
    demoHyperliquidReady() ? provisionDemoHyperliquid(userId) : Promise.resolve(null),
  ])
  const apps: { venue: VenueId; connectionId: string }[] = [...lent.apps]
  if (hl?.ok && !apps.some((a) => a.connectionId === hl.connectionId))
    apps.unshift({ venue: 'hyperliquid', connectionId: hl.connectionId })
  if (hl?.ok) await peekLive(userId)?.connectionsChanged()
  return {
    ...lent,
    apps,
    hyperliquid: hl === null ? null : hl.ok ? { ready: true } : { ready: false, reason: hl.reason },
  }
}

/**
 * A member switched to Demo: if their Demo world is empty, Sōba fills it (their
 * own Hyperliquid Testnet, lent exchange seats). Used by every switch: website,
 * lens menu, voice. Their own Demo logins, if any, are left as they are.
 */
export async function fillDemoIfEmpty(userId: string): Promise<void> {
  const hasDemo = (await liveConnections(userId)).some((row) => row.mode === 'test')
  if (!hasDemo) await startDemo(userId, { guest: false }).catch(() => null)
}

/** How often opening the app re-checks a member's Demo world (lent seats lapse when idle). */
const KEEP_FILLED_MS = 5 * 60_000
const keptAt = new Map<string, number>()

/**
 * A member opened the app in Demo: their Demo world is topped up in the
 * background (their own Hyperliquid Testnet if they have none yet, and the
 * lent exchange seats, which lapse while nobody's there). It never blocks the
 * request and runs at most every few minutes per member.
 */
export function keepDemoFilled(userId: string, now = Date.now()): void {
  if ((keptAt.get(userId) ?? 0) > now - KEEP_FILLED_MS) return
  keptAt.set(userId, now)
  void startDemo(userId, { guest: false }).catch((error) =>
    console.warn(`[demo] keeping Demo filled failed: ${String(error).slice(0, 120)}`),
  )
}
