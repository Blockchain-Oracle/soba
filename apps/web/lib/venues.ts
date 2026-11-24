import type { VenueId } from '@soba/core'

/** Official marks: svgl.app library or each company's GitHub organisation avatar. */
export const VENUE_LOGOS: Partial<Record<VenueId, string>> = {
  hyperliquid: '/logos/hyperliquid.png',
  gram: '/logos/gram.png',
  polymarket: '/logos/polymarket.png',
  trust: '/logos/trust.svg',
  binance: '/logos/binance.svg',
  bybit: '/logos/bybit.jpg',
  okx: '/logos/okx.png',
  coinbase: '/logos/coinbase.svg',
  ibkr: '/logos/ibkr.png',
}

export const TRACK_LABEL = { crypto: 'Crypto & DeFi', exchanges: 'Exchanges & Stocks' } as const

/** Venues whose connect flow is live on this build; the rest land stage by stage. */
export const CONNECTABLE: VenueId[] = ['hyperliquid', 'binance', 'bybit', 'okx', 'coinbase']

export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}
