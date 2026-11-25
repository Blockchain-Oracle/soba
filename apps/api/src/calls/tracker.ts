import { coins } from '../market/coins'
import { callEvents } from './events'
import { type CallRow, expireArmed, expireTracking, openCalls, setOutcome } from './repo'
import { refreshStatus } from './status'

/**
 * Follows each scorable call until the price reaches its first target or its
 * stop (whichever comes first), using the shared Hyperliquid price feed. That
 * is the caller's scorecard. Also moves calls off the glasses when their time
 * is up. Runs for the whole server, not per person.
 */

/** Recheck prices at most this often (the feed ticks about once a second). */
const CHECK_EVERY_MS = 1_000
/** Reload open calls and expire old ones this often. */
const SWEEP_MS = 60_000

const open = new Map<string, CallRow>()
let unsubscribe: (() => void) | null = null
let lastCheck = 0

/** Which came first at this price: the first target, the stop, or neither. */
export function outcomeFor(
  call: Pick<CallRow, 'side' | 'targets' | 'stop'>,
  price: number,
): 'tp1' | 'stop' | null {
  const long = call.side === 'long'
  const tp1 = call.targets[0]
  if (tp1 !== undefined && (long ? price >= tp1 : price <= tp1)) return 'tp1'
  if (call.stop !== null && (long ? price <= call.stop : price >= call.stop)) return 'stop'
  return null
}

function ensureFeed(): void {
  if (open.size > 0 && !unsubscribe) unsubscribe = coins.subscribe(onTick)
  if (open.size === 0 && unsubscribe) {
    unsubscribe()
    unsubscribe = null
  }
}

function onTick(): void {
  const now = Date.now()
  if (now - lastCheck < CHECK_EVERY_MS) return
  lastCheck = now
  for (const call of [...open.values()]) {
    const price = coins.quote(call.symbol).price
    if (price === null) continue
    const hit = outcomeFor(call, price)
    if (!hit) continue
    open.delete(call.id)
    void resolve(call.id, hit)
  }
  ensureFeed()
}

async function resolve(id: string, outcome: 'tp1' | 'stop' | 'expired'): Promise<void> {
  const row = await setOutcome(id, outcome).catch(() => null)
  if (!row) return
  await refreshStatus(row)
  callEvents.emit('changed', { userId: row.userId })
}

/** A new call to follow. */
export function trackCall(row: CallRow): void {
  if (row.outcome !== 'open') return
  open.set(row.id, row)
  ensureFeed()
}

async function sweep(): Promise<void> {
  for (const row of await expireArmed()) {
    await refreshStatus(row)
    callEvents.emit('changed', { userId: row.userId })
  }
  for (const row of await expireTracking()) {
    open.delete(row.id)
    await refreshStatus(row)
  }
  open.clear()
  for (const row of await openCalls()) open.set(row.id, row)
  ensureFeed()
}

export function startCallTracker(): void {
  const run = () =>
    void sweep().catch((error) => console.warn(`[calls] sweep failed: ${String(error).slice(0, 120)}`))
  run()
  setInterval(run, SWEEP_MS).unref()
}
