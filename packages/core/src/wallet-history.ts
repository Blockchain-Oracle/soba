import type { Mode } from './card'
import type { VenueId } from './venues'

/**
 * A wallet's on-chain transactions (plan R4-5), whoever made them: Sōba's own
 * sends and swaps and everything done in the wallet app itself. Shown in
 * Activity beside Sōba's trades, each with its explorer link.
 */
export interface WalletMove {
  asset: string
  /** In the asset's own unit; null when the chain gives none Sōba can read (an unknown token). */
  amount: number | null
  dir: 'in' | 'out'
  valueUsd: number | null
}

export interface WalletTx {
  /** `${connectionId}:${hash}`: unique across wallets. */
  id: string
  connectionId: string
  venue: VenueId
  mode: Mode
  /** "Base", "TON". */
  network: string
  hash: string
  /** ms since epoch. */
  at: number
  /** Received, sent, swapped (out and in together), or a contract call that moved nothing readable. */
  kind: 'in' | 'out' | 'swap' | 'call'
  moves: WalletMove[]
  /** Who it was with: a known name ("Uniswap") or a short address. */
  counterparty: string | null
  /** The larger side's USD value, when known. */
  valueUsd: number | null
  ok: boolean
  explorerUrl: string | null
}

/** How far back wallet history reaches, and how many transactions a wallet shows. */
export const WALLET_HISTORY = {
  days: 90,
  perWallet: 40,
} as const
