import type { VenueId } from '@soba/core'

/**
 * Sōba's own id for one order, as each app takes it: Hyperliquid a
 * 0x-prefixed 16-byte hex (`cloid`); Binance, Bybit and OKX up to 32
 * letters and digits (`clientOrderId` in CCXT). Found again by it after a
 * send got no answer (`money/reconcile.ts`).
 */
export function venueClientId(venue: VenueId, ref: string): string {
  return venue === 'hyperliquid' ? `0x${ref}` : `soba${ref.slice(0, 28)}`
}
