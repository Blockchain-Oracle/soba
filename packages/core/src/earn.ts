import type { Mode } from './card'
import type { VenueId } from './venues'

/**
 * Earn (plan R4-6): what your money can earn where it already sits, and what
 * it is earning now. HYPE staking and the HLP vault on Hyperliquid, Tonstakers
 * (tsTON) from a TON wallet, Lido and Aave from an EVM wallet, and each
 * exchange's flexible savings. Sōba never moves money between apps: each
 * product earns on the app the coins are already in.
 */

export type EarnKind = 'stake' | 'vault' | 'lend' | 'savings'

/**
 * Who approves a deposit or withdrawal: Sōba's trading key on the app (an
 * exchange key, Hyperliquid's agent), the wallet over its own connection
 * (Trust over WalletConnect, Gram over TON Connect: from the glasses too), or
 * the account owner's wallet in the browser (Hyperliquid's staking actions,
 * which only the owner can sign).
 */
export type EarnSigner = 'key' | 'wallet' | 'browser'

export interface EarnPosition {
  /** In the product's asset (HYPE staked, USDC supplied, TON's worth of tsTON). */
  amount: number
  valueUsd: number
  /** Coins on their way back (an unstake waiting out its queue), and when they land. */
  pending?: { amount: number; until: number | null }
  /** Rewards so far, when the app reports them (in the asset). */
  earned?: number | null
  /** Can't be taken out before this time (ms), when the product has a lockup. */
  lockedUntil?: number | null
}

export interface EarnProduct {
  /** Stable across reads: `${connectionId}:${key}`. */
  id: string
  /** The product within its app ("hype-stake", "hlp", "tsTON", "aave-usdc-base", "flex-USDT"). */
  key: string
  connectionId: string
  venue: VenueId
  mode: Mode
  kind: EarnKind
  /** "HYPE staking", "HLP vault", "Tonstakers", "Aave", "Flexible savings". */
  name: string
  /** What goes in: "HYPE", "USDC", "TON", "ETH". */
  asset: string
  /** The chain, for wallet products ("Base", "TON"). */
  network?: string
  /** Yearly rate as a fraction (0.042 = 4.2%), or null when the app gives none. */
  apy: number | null
  /** Lockup and exit in plain words: "Out in 7 days", "Locked 4 days after a deposit", "Anytime". */
  terms: string
  /** Coins free to put in now, in the asset. */
  available: number | null
  position: EarnPosition | null
  signer: EarnSigner
  /** What Sōba can do here now; empty when read-only (with `off` saying why). */
  can: EarnAction[]
  off?: string
}

/** Put in, take out, or (testnets) get free test coins from the protocol's faucet first. */
export type EarnAction = 'deposit' | 'withdraw' | 'faucet'

/** The smallest amount each kind of product takes, in USD, before the app's own minimums. */
export const EARN = {
  minUsd: 1,
  /** Products and positions are read again this often while someone looks. */
  readTtlMs: 60_000,
} as const
