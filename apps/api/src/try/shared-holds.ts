import { TRY } from './house'

/**
 * The shared Binance Demo login is one account for every visitor, so two
 * people trading the same coin there would act on each other's position.
 * A coin is held by whoever last traded it through the shared login; anyone
 * else is told to pick another coin until that person has been away for a
 * seat's idle time. One server process, so the holds live in memory.
 */
const holds = new Map<string, { userId: string; at: number }>()

const key = (houseConnectionId: string, coin: string) => `${houseConnectionId}:${coin.toUpperCase()}`

/** The shared house login a visitor's lent row points at, or null if it isn't a shared one. */
export function sharedHouseLogin(meta: Record<string, unknown>): string | null {
  const ref = meta.house as { user?: unknown; connection?: unknown } | undefined
  return ref?.user === TRY.houseUser && typeof ref.connection === 'string' ? ref.connection : null
}

/** Claim this coin for this user on the shared login, or say who has it (null = it's theirs now). */
export function claimSharedCoin(houseConnectionId: string, coin: string, userId: string, now = Date.now()) {
  const k = key(houseConnectionId, coin)
  const held = holds.get(k)
  if (held && held.userId !== userId && now - held.at < TRY.idleMs) return held
  holds.set(k, { userId, at: now })
  return null
}

/** A visitor's demo ended: their coins are free again. */
export function releaseSharedCoins(userId: string): void {
  for (const [k, held] of holds) if (held.userId === userId) holds.delete(k)
}
