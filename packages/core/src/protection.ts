import type { Position, VenueOrder } from './portfolio'

function beforeLiquidation(p: Position, price: number): boolean {
  const liq = p.liquidationPrice
  if (liq === null || !Number.isFinite(price) || price <= 0 || !Number.isFinite(p.markPrice)) return false
  return p.side === 'long' ? liq < price && price < p.markPrice : p.markPrice < price && price < liq
}

/** A default risk warning may rest only while its full-position stop evidence is current. */
export function protectedBeforeLiquidation(p: Position, now = Date.now()): boolean {
  const cover = p.protectionBeforeLiquidation
  return (
    !!cover && cover.validUntil > now && cover.size === p.size && beforeLiquidation(p, cover.triggerPrice)
  )
}

/** Remaining quantities of distinct, armed closing stops, along the adverse price path. */
export function liquidationProtection(
  p: Position,
  orders: readonly VenueOrder[],
  validUntil: number,
  now = Date.now(),
): Position['protectionBeforeLiquidation'] {
  if (!(validUntil > now) || !(p.size > 0) || !Number.isFinite(p.size)) return undefined
  const seen = new Set<string>()
  const stops = orders
    .filter((o) => {
      const qualifies =
        o.connectionId === p.connectionId &&
        o.venue === p.venue &&
        o.mode === p.mode &&
        o.instrument === p.instrument &&
        o.kind === 'stop' &&
        o.reduceOnly &&
        o.side === (p.side === 'long' ? 'sell' : 'buy') &&
        o.triggerPrice !== null &&
        o.triggerExecution !== 'unknown' &&
        (o.triggerExecution !== 'limit' || o.price !== null) &&
        beforeLiquidation(p, o.triggerPrice) &&
        (o.price === null ||
          (beforeLiquidation(p, o.price) &&
            (p.side === 'long' ? o.price <= o.triggerPrice : o.price >= o.triggerPrice)))
      if (!qualifies || seen.has(o.orderId)) return false
      seen.add(o.orderId)
      return true
    })
    .sort((a, b) =>
      p.side === 'long' ? b.triggerPrice! - a.triggerPrice! : a.triggerPrice! - b.triggerPrice!,
    )
  let covered = 0
  for (const stop of stops) {
    if (stop.closesPosition) covered = p.size
    else if (Number.isFinite(stop.size) && stop.size > 0) covered += stop.size
    // Only floating-point summation error is tolerated; no missing venue lot is rounded up.
    if (covered >= p.size || p.size - covered <= Number.EPSILON * p.size * Math.max(1, stops.length))
      return { triggerPrice: stop.triggerPrice!, size: p.size, validUntil }
  }
  return undefined
}
