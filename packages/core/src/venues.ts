import type { Mode } from './card'

/**
 * The nine apps Sōba connects (event Tracks 2 and 3), with what each supports
 * in Live and Test. This one table drives the website's connection cards, the
 * capability notes users see, and what actions the server offers on the glasses.
 */

// Plain data, no schema library: the landing page imports this table, and a
// validator here would ship zod to every visitor for nothing.
export const VENUE_IDS = [
  'hyperliquid',
  'polymarket',
  'gram',
  'trust',
  'binance',
  'bybit',
  'okx',
  'coinbase',
  'ibkr',
] as const
export type VenueId = (typeof VENUE_IDS)[number]

export type Capability = 'positions' | 'balances' | 'odds' | 'close' | 'margin' | 'stop' | 'order' | 'send'

export interface VenueInfo {
  id: VenueId
  name: string
  track: 'crypto' | 'exchanges'
  kind: 'perps' | 'prediction' | 'wallet' | 'exchange' | 'broker'
  /** Short line under the name on the website. */
  blurb: string
  /** How a user connects (plain words). */
  connectWith: string
  live: { available: boolean; capabilities: Capability[]; note?: string }
  test: { available: boolean; capabilities: Capability[]; label: string; note?: string }
}

export const VENUES: Record<VenueId, VenueInfo> = {
  hyperliquid: {
    id: 'hyperliquid',
    name: 'Hyperliquid',
    track: 'crypto',
    kind: 'perps',
    blurb: 'Perpetuals on its own chain',
    connectWith: 'Connect a wallet, then approve Sōba once to trade. It can never withdraw.',
    live: { available: true, capabilities: ['positions', 'balances', 'close', 'margin', 'stop', 'order'] },
    test: {
      available: true,
      label: 'Testnet',
      capabilities: ['positions', 'balances', 'close', 'margin', 'stop', 'order'],
      note: 'Test USDC comes from the Hyperliquid faucet, which needs one mainnet deposit from the same wallet.',
    },
  },
  polymarket: {
    id: 'polymarket',
    name: 'Polymarket',
    track: 'crypto',
    kind: 'prediction',
    blurb: 'Prediction markets',
    connectWith: 'Connect your wallet. Watching needs nothing else; trading needs a one-time approval.',
    live: { available: true, capabilities: ['positions', 'odds', 'order', 'close'] },
    test: {
      available: true,
      label: 'Read-only',
      capabilities: ['positions', 'odds'],
      note: "Polymarket's test exchange needs approval, so Test shows real odds and positions without trading.",
    },
  },
  gram: {
    id: 'gram',
    name: 'Gram Wallet',
    track: 'crypto',
    kind: 'wallet',
    blurb: 'TON and multichain wallet for Telegram',
    connectWith: 'Connect with TON Connect or WalletConnect. Every send is approved in your wallet.',
    live: { available: true, capabilities: ['balances', 'send'] },
    test: { available: true, label: 'TON testnet', capabilities: ['balances', 'send'] },
  },
  trust: {
    id: 'trust',
    name: 'Trust Wallet',
    track: 'crypto',
    kind: 'wallet',
    blurb: 'Multichain wallet',
    connectWith: 'Connect with WalletConnect. Every send is approved in your wallet.',
    live: { available: true, capabilities: ['balances', 'send'] },
    test: { available: true, label: 'Testnets', capabilities: ['balances', 'send'] },
  },
  binance: {
    id: 'binance',
    name: 'Binance',
    track: 'exchanges',
    kind: 'exchange',
    blurb: 'Spot and futures',
    connectWith: 'Create an API key that can trade but not withdraw, locked to Sōba’s server.',
    live: { available: true, capabilities: ['positions', 'balances', 'close', 'margin', 'order', 'stop'] },
    test: {
      available: true,
      label: 'Demo Trading',
      capabilities: ['positions', 'balances', 'close', 'margin', 'order', 'stop'],
      note: 'Binance Demo uses its own prices and practice funds. Wallet transfers aren’t available there.',
    },
  },
  bybit: {
    id: 'bybit',
    name: 'Bybit',
    track: 'exchanges',
    kind: 'exchange',
    blurb: 'Unified trading account',
    connectWith: 'Create an API key that can trade but not withdraw, locked to Sōba’s server.',
    live: { available: true, capabilities: ['positions', 'balances', 'close', 'margin', 'order', 'stop'] },
    test: {
      available: true,
      label: 'Demo Trading',
      capabilities: ['positions', 'balances', 'close', 'margin', 'order', 'stop'],
      note: 'Bybit Demo is a separate practice account (50,000 USDT to start). Transfers aren’t available there.',
    },
  },
  okx: {
    id: 'okx',
    name: 'OKX',
    track: 'exchanges',
    kind: 'exchange',
    blurb: 'Spot and derivatives',
    connectWith: 'Create an API key with Read and Trade only, locked to Sōba’s server.',
    live: { available: true, capabilities: ['positions', 'balances', 'close', 'margin', 'order', 'stop'] },
    test: {
      available: true,
      label: 'Demo Trading',
      capabilities: ['positions', 'balances', 'close', 'margin', 'order', 'stop'],
      note: 'Deposits, withdrawals and transfers aren’t available in OKX Demo.',
    },
  },
  coinbase: {
    id: 'coinbase',
    name: 'Coinbase',
    track: 'exchanges',
    kind: 'exchange',
    blurb: 'Advanced Trade',
    connectWith: 'Create a View key (read-only) in the Coinbase Developer Platform.',
    live: { available: true, capabilities: ['balances'] },
    test: {
      available: false,
      label: 'Not offered',
      capabilities: [],
      note: "Coinbase's sandbox only returns fixed sample answers, so Sōba connects Coinbase in Live, read-only.",
    },
  },
  ibkr: {
    id: 'ibkr',
    name: 'Interactive Brokers',
    track: 'exchanges',
    kind: 'broker',
    blurb: 'Stocks and more',
    connectWith: 'Sign in to your IBKR account through Sōba’s secure gateway.',
    live: { available: true, capabilities: ['positions', 'balances', 'close'] },
    test: { available: true, label: 'Paper', capabilities: ['positions', 'balances', 'close'] },
  },
}

export const VENUE_ORDER: VenueId[] = [
  'hyperliquid',
  'polymarket',
  'gram',
  'trust',
  'binance',
  'bybit',
  'okx',
  'coinbase',
  'ibkr',
]

export function modeLabelFor(venue: VenueId, mode: Mode): string {
  return mode === 'live' ? 'Live' : VENUES[venue].test.label
}

/** Thresholds that decide what counts as urgent on the glasses. */
export const RISK = {
  /** Liquidation closer than this (percent of mark price) is urgent. */
  urgentLiqDistancePct: 10,
  /** Liquidation closer than this is shown as a warning. */
  warnLiqDistancePct: 20,
} as const

/** Preset sizes for actions on the glasses (no typing on the lens). */
export const PRESETS = {
  closePercents: [25, 50, 100],
  marginStepUsd: 25,
  stopDistancePct: 2,
  /** Price buffer for market-style IOC orders. */
  marketSlippage: 0.01,
} as const
