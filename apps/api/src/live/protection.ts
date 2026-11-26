import { liquidationProtection } from '@soba/core'
import type { AccountSnapshot, Position, VenueOrder } from '../venues/types'

/** Public price updates may redraw risk, but cannot renew private stop/position evidence. */
export function withProtection(
  snapshot: AccountSnapshot,
  changedAt: number | ((p: Position) => number) = 0,
  now = Date.now(),
): AccountSnapshot {
  return {
    ...snapshot,
    positions: snapshot.positions.map((p) => {
      const cutoff = typeof changedAt === 'number' ? changedAt : changedAt(p)
      const positionAt = p.positionReadAt ?? snapshot.positionsAt ?? 0
      const own =
        p.connectionId === snapshot.connectionId && p.venue === snapshot.venue && p.mode === snapshot.mode
      const positionsFresh = own && positionAt > cutoff
      const validUntil = Math.min(snapshot.ordersValidUntil ?? 0, positionAt + 60_000)
      let cover =
        positionsFresh && (snapshot.ordersAt ?? 0) > cutoff
          ? liquidationProtection(p, snapshot.orders ?? [], validUntil, now)
          : undefined
      if (positionsFresh && p.fullPositionStop) {
        const native: VenueOrder = {
          connectionId: p.connectionId,
          venue: p.venue,
          mode: p.mode,
          orderId: 'native-full-stop',
          instrument: p.instrument,
          symbol: p.symbol,
          side: p.side === 'long' ? 'sell' : 'buy',
          kind: 'stop',
          price: null,
          triggerPrice: p.fullPositionStop,
          size: p.size,
          reduceOnly: true,
          closesPosition: true,
          placedAt: positionAt,
        }
        cover = liquidationProtection(p, [native], positionAt + 60_000, now) ?? cover
      }
      return { ...p, protectionBeforeLiquidation: cover }
    }),
  }
}
