import type { Mode, VenueId } from '@soba/core'

/**
 * One normalised shape for every venue, so the card composer, alerts and
 * voice never care whether a position came from Hyperliquid or Bybit.
 */
export interface Position {
  connectionId: string
  venue: VenueId
  mode: Mode
  /** The coin or ticker as the user knows it: "ETH", "BTC", "AAPL". */
  symbol: string
  /**
   * The venue's own market id, unique within a connection: "ETH" on
   * Hyperliquid, "BTC/USDT:USDT" on an exchange (CCXT symbol). Used in ids.
   */
  instrument: string
  side: 'long' | 'short'
  /** Absolute size in the instrument's units. */
  size: number
  entryPrice: number
  markPrice: number
  unrealizedPnlUsd: number
  /** Return on margin as a fraction (0.021 = +2.1%). */
  returnOnMargin: number
  leverage: number
  marginMode: 'cross' | 'isolated'
  liquidationPrice: number | null
  /** Percent move against the position that would liquidate it. */
  liquidationDistancePct: number | null
  /** Existing reduce-only stop, if any. */
  stopPrice: number | null
  asOf: number
}

/** A spot holding, for accounts that hold coins rather than positions (Coinbase). */
export interface Holding {
  asset: string
  amount: number
  valueUsd: number
}

export interface AccountSnapshot {
  connectionId: string
  venue: VenueId
  mode: Mode
  /** Total account value (equity) in USD, if the venue reports it. */
  accountValueUsd: number | null
  /** Free to use for new trades, in USD, if the venue reports it. */
  freeUsd?: number | null
  positions: Position[]
  /** Largest holdings first. Only for spot accounts. */
  holdings?: Holding[]
  asOf: number
}

/**
 * A preset action on one position, named by instrument and side (hedge-mode
 * accounts can hold a long and a short in the same market). The encoded id is
 * opaque to the plugin and re-validated by the server against live state.
 */
interface ActionTarget {
  instrument: string
  side: 'long' | 'short'
}
export type VenueAction =
  | (ActionTarget & { kind: 'close'; percent: number })
  | (ActionTarget & { kind: 'margin'; deltaUsd: number })
  | (ActionTarget & { kind: 'stop'; distancePct: number })
  | (ActionTarget & { kind: 'clearStop' })

/** A running stream for one connection. */
export interface VenueWatch {
  stop: () => void
  /** Re-read slow-changing state now (after an action). */
  refresh: () => Promise<void>
  /** Present only when this connection can act (it holds a trading key). */
  execute?: (action: VenueAction, position: Position) => Promise<ActionResult>
}

export interface ActionResult {
  ok: boolean
  /** One short line for the receipt, e.g. "Closed 0.05 ETH at 3,061". */
  headline: string
  detail?: string
  venueRef?: string
}

export function liquidationDistancePct(
  side: 'long' | 'short',
  mark: number,
  liq: number | null,
): number | null {
  if (liq === null || !Number.isFinite(liq) || liq <= 0 || mark <= 0) return null
  const distance = side === 'long' ? (mark - liq) / mark : (liq - mark) / mark
  return Math.max(0, distance * 100)
}
