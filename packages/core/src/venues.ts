import type { Mode } from './card'

/**
 * The eight apps Sōba connects (event Tracks 2 and 3), with what each supports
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
] as const
export type VenueId = (typeof VENUE_IDS)[number]

export interface VenueInfo {
  id: VenueId
  name: string
  track: 'crypto' | 'exchanges'
  kind: 'perps' | 'prediction' | 'wallet' | 'exchange'
  /** Short line under the name on the website. */
  blurb: string
  /** How a user connects (plain words). */
  connectWith: string
  live: { available: boolean; note?: string }
  test: { available: boolean; label: string; note?: string }
}

export const VENUES: Record<VenueId, VenueInfo> = {
  hyperliquid: {
    id: 'hyperliquid',
    name: 'Hyperliquid',
    track: 'crypto',
    kind: 'perps',
    blurb: 'Crypto futures on its own chain',
    connectWith: 'Connect a wallet, then approve Sōba once to trade. It can never withdraw.',
    live: { available: true },
    test: {
      available: true,
      label: 'Testnet',

      note: 'Testnet USDC comes from Hyperliquid’s faucet. It needs one real deposit from this wallet first.',
    },
  },
  polymarket: {
    id: 'polymarket',
    name: 'Polymarket',
    track: 'crypto',
    kind: 'prediction',
    blurb: 'Prediction markets',
    connectWith: 'Connect your wallet. Read-only needs nothing else; trading needs a one-time approval.',
    live: { available: true },
    test: {
      available: false,
      label: 'Not offered',

      note: 'Polymarket has no Demo account. Switch to Real to connect.',
    },
  },
  gram: {
    id: 'gram',
    name: 'Gram Wallet',
    track: 'crypto',
    kind: 'wallet',
    blurb: 'TON wallet inside Telegram',
    connectWith:
      'Connect with TON Connect (Gram Wallet, Keeper, Walt or My Wallet). Every send is approved in your wallet.',
    live: { available: true },
    test: { available: true, label: 'TON testnet' },
  },
  trust: {
    id: 'trust',
    name: 'Trust Wallet',
    track: 'crypto',
    kind: 'wallet',
    blurb: 'Multichain wallet',
    connectWith: 'Connect with WalletConnect. Every send is approved in your wallet.',
    live: { available: true },
    test: { available: true, label: 'Testnets' },
  },
  binance: {
    id: 'binance',
    name: 'Binance',
    track: 'exchanges',
    kind: 'exchange',
    blurb: 'Spot and futures',
    connectWith: 'Create an API key that can trade but not withdraw, locked to Sōba’s server.',
    live: { available: true },
    test: {
      available: true,
      label: 'Demo Trading',

      note: 'Binance Demo uses its own prices and demo funds. Wallet transfers aren’t available there.',
    },
  },
  bybit: {
    id: 'bybit',
    name: 'Bybit',
    track: 'exchanges',
    kind: 'exchange',
    blurb: 'Unified trading account',
    connectWith: 'Create an API key that can trade but not withdraw, locked to Sōba’s server.',
    live: { available: true },
    test: {
      available: true,
      label: 'Demo Trading',

      note: 'Bybit Demo is a separate demo account (50,000 USDT to start). Transfers aren’t available there.',
    },
  },
  okx: {
    id: 'okx',
    name: 'OKX',
    track: 'exchanges',
    kind: 'exchange',
    blurb: 'Spot and derivatives',
    connectWith: 'Create an API key with Read and Trade only, locked to Sōba’s server.',
    live: { available: true },
    test: {
      available: true,
      label: 'Demo Trading',

      note: 'Deposits, withdrawals and transfers aren’t available in OKX Demo.',
    },
  },
  coinbase: {
    id: 'coinbase',
    name: 'Coinbase',
    track: 'exchanges',
    kind: 'exchange',
    blurb: 'Spot on Advanced Trade',
    connectWith:
      'Create a key with View, and Trade to buy and sell from Sōba, in the Coinbase Developer Platform. Never Transfer.',
    live: { available: true },
    test: {
      available: false,
      label: 'Not offered',

      note: 'Coinbase has no usable demo account, so Sōba connects it in Real only.',
    },
  },
}

/**
 * The wallet Sōba makes and holds for a demo account (test coins, signed by
 * Sōba). It fills the Demo Trust Wallet (EVM) and Gram Wallet (TON) slots,
 * marked `custody: 'server'`, and is always shown under this name.
 */
export const DEMO_WALLET_NAME = 'Sōba demo wallet'

export const VENUE_ORDER: VenueId[] = [
  'hyperliquid',
  'polymarket',
  'gram',
  'trust',
  'binance',
  'bybit',
  'okx',
  'coinbase',
]

/**
 * A login's world in Sōba's two words, Real and Practice:
 * the provider's own name ("Demo Trading", "Testnet") appears only where you
 * connect. `venue` stays so a caller can't drop which app it means.
 */
export function modeLabelFor(_venue: VenueId, mode: Mode): string {
  return mode === 'live' ? 'Real' : 'Demo'
}

/** The website's tag for a login's world: Real or Practice. */
export function modeTagFor(venue: VenueId, mode: Mode): string {
  return modeLabelFor(venue, mode)
}

/** Whether an app's practice account can place trades (Polymarket's is read-only). */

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
  /** Take-profit this far from the mark price, in percent. */
  targetDistancePct: 4,
  /** Opening from a coin card on the glasses: the margin put in, and the leverage. */
  openMarginUsd: 25,
  openLeverage: 5,
  /** Swaps and spot ↔ perps moves from the glasses, in dollars. */
  swapUsd: 25,
  /** Price buffer for market-style IOC orders. */
  marketSlippage: 0.01,
  /** Prediction markets: sell half or all of a holding. */
  sellPercents: [50, 100],
  /** Prediction markets: add this much (USD) to a holding. */
  buyMoreUsd: 10,
  /** Prediction markets: never pay more than this many cents above the current price. */
  predictionSlippageCents: 2,
} as const

/** Prediction markets: what makes a holding worth a glance. */
export const PREDICTION = {
  /** A market ending sooner than this (hours) is flagged on its card. */
  endingSoonHours: 24,
} as const

/** Hyperliquid's own explorer for each world: a transaction, or every transaction of an account. */
export const hyperliquidExplorer = (mode: Mode) =>
  mode === 'test' ? 'https://app.hyperliquid-testnet.xyz/explorer' : 'https://app.hyperliquid.xyz/explorer'
