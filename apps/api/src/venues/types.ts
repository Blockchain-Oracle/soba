import type { Holding, Mode, Position, PredictionPosition, VenueId } from '@soba/core'

// The shapes every venue is normalised to live in @soba/core (the website reads them too).
export type { Holding, Position, PredictionPosition } from '@soba/core'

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
  /** Prediction-market holdings (Polymarket). */
  predictions?: PredictionPosition[]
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

/** Actions on a prediction holding, named by the outcome's token id. */
export type PredictionAction =
  | { kind: 'sell'; tokenId: string; percent: number }
  | { kind: 'buy'; tokenId: string; usd: number }

/** A trade that filled at the venue (by the user anywhere, or by Sōba). */
export interface Fill {
  connectionId: string
  /** The venue's order id, when it reports one: matches a Sōba receipt's venueRef. */
  orderId: string | null
  /** Unique per fill at the venue, for de-duplication. */
  fillId: string
  /** What was traded, as the user knows it: "ETH", or a market question. */
  market: string
  side: 'buy' | 'sell'
  size: number
  price: number
  /** USD value of the fill, when known. */
  valueUsd: number | null
  /** Outcome traded, for prediction markets ("Yes"), and its token. */
  outcome?: string
  tokenId?: string
  at: number
}

/** What a running stream reports back. */
export interface WatchEvents {
  onSnapshot: (snapshot: AccountSnapshot) => void
  onError: (message: string) => void
  /** New fills since the stream started (never the history before it). */
  onFill?: (fill: Fill) => void
}

/**
 * Open a new position (copying a call): a margin in USD at a leverage, with an
 * optional stop and first take-profit placed right after the fill.
 */
export interface OpenOrder {
  /** The base asset as people write it: "SOL". */
  symbol: string
  side: 'long' | 'short'
  marginUsd: number
  leverage: number
  stop: number | null
  takeProfit: number | null
}

export interface OpenResult extends ActionResult {
  fillPrice?: number
  /** Size filled, in the base asset. */
  size?: number
  /** The leverage used (the asked one, capped to what the market allows). */
  leverage?: number
}

/** A running stream for one connection. */
export interface VenueWatch {
  stop: () => void
  /** Re-read slow-changing state now (after an action). */
  refresh: () => Promise<void>
  /** Present only when this connection can act (it holds a trading key). */
  execute?: (action: VenueAction, position: Position) => Promise<ActionResult>
  /** Prediction venues: present only when this connection can trade. */
  executePrediction?: (action: PredictionAction, prediction: PredictionPosition) => Promise<ActionResult>
  /** Perps venues that can trade: open a new position (copying a call). */
  open?: (order: OpenOrder) => Promise<OpenResult>
  /** Whether this venue lists a perp for the symbol (undefined while unknown). */
  lists?: (symbol: string) => boolean | undefined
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
