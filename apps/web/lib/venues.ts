import { VENUES, type VenueId } from '@soba/core'

/** Official marks: svgl.app library or each company's GitHub organisation avatar. */
export const VENUE_LOGOS: Record<VenueId, string> = {
  hyperliquid: '/logos/hyperliquid.png',
  gram: '/logos/gram.png',
  polymarket: '/logos/polymarket.png',
  trust: '/logos/trust.svg',
  binance: '/logos/binance.svg',
  bybit: '/logos/bybit.jpg',
  okx: '/logos/okx.png',
  coinbase: '/logos/coinbase.svg',
}

/** Venues whose connect flow is live on this build; the rest land stage by stage. */
/**
 * Each app's own brand colour. Used only as a faint tint behind that app's
 * page header, so you know whose page you're on at a glance. Never on text,
 * buttons or numbers.
 */
export const VENUE_TINT: Record<VenueId, string> = {
  hyperliquid: '#50d2c1',
  polymarket: '#2e5cff',
  binance: '#f0b90b',
  bybit: '#f7a600',
  okx: '#c9ccd1',
  coinbase: '#0052ff',
  gram: '#0098ea',
  trust: '#3375bb',
}

export const CONNECTABLE: VenueId[] = [
  'hyperliquid',
  'polymarket',
  'gram',
  'trust',
  'binance',
  'bybit',
  'okx',
  'coinbase',
]

/** "0x12ab…9f3c" for an address; a name with spaces ("Sōba practice · seat 1") stays whole. */
export function shortAddress(address: string): string {
  return address.length > 12 && !/\s/.test(address) ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}

/** What to call a connection: the Sōba demo wallet by its own name, any other by its app's. */
export function appName(conn: { venue: string; name?: string }): string {
  return conn.name ?? VENUES[conn.venue as VenueId]?.name ?? conn.venue
}
