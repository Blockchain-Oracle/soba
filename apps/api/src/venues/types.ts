import type {
  AppWallet,
  EarnAction,
  EarnProduct,
  Holding,
  Mode,
  OrderType,
  Position,
  PredictionPosition,
  SpotChartRange,
  SpotPoint,
  VenueId,
  VenueOrder,
} from '@soba/core'

// The shapes every venue is normalised to live in @soba/core (the website reads them too).
export type { Holding, Position, PredictionPosition, VenueOrder } from '@soba/core'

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
  /** Orders waiting at the venue: limits, stops, targets, TWAPs. */
  orders?: VenueOrder[]
  asOf: number
  /**
   * When the venue last reported the positions themselves (not a price or an
   * order tick re-stamping cached ones). A Result only trusts positions read
   * after its send.
   */
  positionsAt?: number
  /** Last successful private order read/event and its source's freshness deadline. */
  ordersAt?: number
  ordersValidUntil?: number
  /**
   * Where the app's cash sits, for money readiness (`36-money-readiness.md`):
   * the wallet trades spend from, the app's other wallets holding cash a move
   * would bring, and whether Sōba can make that move. Absent: only `freeUsd`.
   */
  wallets?: { free: AppWallet | null; elsewhere: AppWallet[]; canMove: boolean }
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
/**
 * `size` (close) and `price` (stop, target) are the exact terms a read-back
 * showed. When set, the venue runs them as reviewed instead of working them
 * out again from the position's size and mark at send time.
 */
export type VenueAction =
  | (ActionTarget & { kind: 'close'; percent: number; size?: number })
  | (ActionTarget & { kind: 'margin'; deltaUsd: number })
  /** `size`: the quantity it protects (the whole position as reviewed). */
  | (ActionTarget & { kind: 'stop'; distancePct: number; price?: number; size?: number })
  /** `price`: the stop it removes, as reviewed. */
  | (ActionTarget & { kind: 'clearStop'; price?: number })
  | (ActionTarget & { kind: 'target'; distancePct: number; price?: number; size?: number })
  | (ActionTarget & { kind: 'clearTarget'; price?: number })
  | (ActionTarget & { kind: 'leverage'; leverage: number })

/** Actions on a prediction holding, named by the outcome's token id. */
export type PredictionAction =
  /** `shares`: exactly what the read-back showed it sells. */
  | { kind: 'sell'; tokenId: string; percent: number; shares?: number }
  | { kind: 'buy'; tokenId: string; usd: number }

/**
 * A new bet on any open market, as reviewed. Market bets spend `usd` now at
 * no worse than `maxPrice`; limit bets rest for exactly `shares` at `limitPrice`.
 */
export interface BetOrder {
  slug: string
  question: string
  outcome: string
  tokenId: string
  usd: number
  /** The market's own rules, read when it was reviewed. */
  tick: number
  minShares: number
  negRisk: boolean
  limitPrice?: number
  /** Limit bets: the shares the read-back showed (two decimals). */
  shares?: number
  /** Market bets: the highest price the read-back's fill reached. */
  worstPrice?: number
}

/** A move into or out of an Earn product, in the product's asset (`all`: the whole position). */
export interface EarnOrder {
  product: EarnProduct
  action: EarnAction
  amount: number
  all?: boolean
}

/** A trade that filled at the venue (by the user anywhere, or by Sōba). */
export interface Fill {
  connectionId: string
  /** Exact venue market identity where available; display symbols alone may collide. */
  instrument?: string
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
  /**
   * What it did to the position, when the venue says (Hyperliquid's `dir` and
   * `startPosition`): opened, added to, reduced, closed or flipped it.
   */
  effect?: 'opened' | 'added' | 'reduced' | 'closed' | 'flipped'
  /** The side of the position it acted on (before a flip: the side it closed). */
  positionSide?: 'long' | 'short'
  /** P/L this fill realized, before fees (Hyperliquid's `closedPnl`). */
  closedPnlUsd?: number
  /** The fee it paid, in dollars. */
  feeUsd?: number
  /** The account was liquidated: this fill is the venue closing it (Hyperliquid's `liquidation`). */
  liquidated?: boolean
}

/** What a running stream reports back. */
export interface WatchEvents {
  onAuthenticated?: (at: number) => void
  onSnapshot: (snapshot: AccountSnapshot) => void
  onError: (message: string) => void
  /** New fills since the stream started (never the history before it). */
  onFill?: (fill: Fill) => void
}

/**
 * A new order: a position worth `sizeUsd` at a leverage, entering at market,
 * at a limit price, when a stop price is crossed, or spread over minutes
 * (TWAP); optionally with a take-profit and a stop attached to it.
 */
export interface OpenOrder {
  /** The base asset as people write it: "SOL". */
  symbol: string
  /** Sōba's own id for this send (`venueClientId`), so it can be found after no answer. */
  clientRef?: string
  side: 'long' | 'short'
  /** The position's value in USD (margin × leverage). */
  sizeUsd: number
  leverage: number
  /** Copies and the lens use cross; the website ticket picks. */
  marginMode?: 'cross' | 'isolated'
  /** Market when left out. */
  orderType?: OrderType
  /** The limit price (limit) or the price that sets it off (stop). */
  price?: number
  twapMinutes?: number
  reduceOnly?: boolean
  stop: number | null
  takeProfit: number | null
  /**
   * Spoken orders: the stop and target as distances from the price, placed
   * from the price on the order's own network when it runs (Testnet's differs).
   */
  protectPct?: { stop: number | null; target: number | null }
}

export interface OpenResult extends ActionResult {
  fillPrice?: number
  /** Size filled, in the base asset. */
  size?: number
  /** The leverage used (the asked one, capped to what the market allows). */
  leverage?: number
  /** It rests at the venue (a limit, a stop entry, a TWAP) rather than filled now. */
  resting?: boolean
}

/**
 * A spot swap: sell one coin for another, sized in dollars of what's sold.
 * One side is always the venue's quote coin (USDC on Hyperliquid, USDT on
 * the exchanges), because that's what spot pairs trade against.
 */
export interface SwapOrder {
  sell: string
  buy: string
  /** Wallets: the network the swap runs on. */
  network?: string
  amountUsd: number
}

export interface SwapResult extends ActionResult {
  /** How much of the bought coin arrived (or of the sold coin went). */
  size?: number
  fillPrice?: number
}

/**
 * Move the quote coin between the same account's spot and perps (futures)
 * balances. Never to anyone else: the destination is the account itself.
 */
export interface TransferOrder {
  to: 'spot' | 'perps'
  amountUsd: number
}

/**
 * Who is waiting on a stream: someone wearing glasses, an open website tab, or
 * nobody in particular (a background read). Venues with scarce live streams
 * (Hyperliquid's per-IP user limit) hand them out in this order.
 */
export type WatchPriority = 'glasses' | 'viewer' | 'background'

/** A running stream for one connection. */
export interface VenueWatch {
  stop: () => void
  /** Who is watching changed (glasses put on or taken off). */
  prioritise?: (priority: WatchPriority) => void
  /** Re-read slow-changing state now (after an action). */
  refresh: () => Promise<void>
  /** Present only when this connection can act (it holds a trading key). */
  execute?: (action: VenueAction, position: Position, send?: { clientRef?: string }) => Promise<ActionResult>
  /** Prediction venues: present only when this connection can trade. */
  executePrediction?: (action: PredictionAction, prediction: PredictionPosition) => Promise<ActionResult>
  /** Prediction venues that can trade: a new bet on any open market (not only one already held). */
  placeBet?: (order: BetOrder) => Promise<ActionResult>
  /** Perps venues that can trade: open a new position (copying a call, the ticket, the lens). */
  open?: (order: OpenOrder) => Promise<OpenResult>
  /** Cancel an order waiting at the venue. */
  cancel?: (order: VenueOrder) => Promise<ActionResult>
  /** One of Sōba's orders found by its own id (after a send got no answer): where it stands. */
  findOrder?: (clientRef: string, symbol: string, since: number) => Promise<FoundOrder | null>
  /** The most leverage a coin allows here (undefined while unknown). */
  maxLeverage?: (symbol: string) => number | undefined
  /** Whether this venue lists a perp for the symbol (undefined while unknown). */
  lists?: (symbol: string) => boolean | undefined
  /** Every coin this venue lists a perp for (undefined while unknown, or when it lists every coin Sōba shows). */
  listed?: () => string[] | undefined
  /** The smallest order this venue takes on the symbol's perp, in dollars at `price` (null while unknown). */
  minOrderUsd?: (symbol: string, price: number) => number | null
  /** Spot venues that can trade: swap a coin for the quote coin, or back. */
  swap?: (order: SwapOrder) => Promise<SwapResult>
  /** Move the quote coin between this account's own spot and perps balances. */
  transfer?: (order: TransferOrder) => Promise<ActionResult>
  /** Practice only: the app's own top-up of practice money (Bybit and OKX Demo Trading). */
  topUp?: () => Promise<ActionResult>
  /** Real only: Funding → trading, inside the user's own account (Bybit, OKX). */
  moveFromFunding?: (coin: string, amountUsd: number) => Promise<ActionResult>
  /** Coins this account can swap here (against the quote coin), undefined while unknown. */
  swapCoins?: () => string[] | undefined
  /** The coin spot pairs trade against here. */
  quoteCoin?: string
  /** A spot coin's price against the quote coin on this venue now. */
  spotPrice?: (coin: string) => Promise<number | null>
  /** A spot coin's closes over a range, from this venue's own spot book (oldest first). */
  spotHistory?: (coin: string, range: SpotChartRange) => Promise<SpotPoint[]>
  /**
   * The sandbox's paper account: a coin's price as this account sees it (live
   * Mainnet, moved by the visitor's "what if"), so every check uses it.
   */
  mark?: (symbol: string) => number | null
  /** The sandbox's "what if the price moves?": `offset` as a share of the live price (0.05 = 5% higher). */
  nudge?: (symbol: string, offset: number) => void
  /** Earn products on this app and what it holds in them (plan R4-6); the snapshot gives balances. */
  earn?: (snapshot: AccountSnapshot | undefined) => Promise<EarnProduct[]>
  /** Sōba-signed Earn moves: HLP through the agent, exchange savings through the key. */
  earnMove?: (order: EarnOrder) => Promise<ActionResult>
  /** Where to send a coin to fund this account (exchanges, Mainnet). */
  depositAddress?: (
    coin: string,
    network?: string,
  ) => Promise<{ address: string; tag?: string; network?: string } | { error: string }>
}

/** An order found by Sōba's id: its state at the app, and how much of it filled (in the coin). */
export interface FoundOrder {
  status: 'filled' | 'partial' | 'open' | 'cancelled' | 'rejected' | 'missing'
  filled?: number
}

export interface ActionResult {
  ok: boolean
  /** One short line for the receipt, e.g. "Closed 0.05 ETH at 3,061". */
  headline: string
  detail?: string
  venueRef?: string
  /**
   * The Result screen's lines when there's more to say than headline and
   * detail: what changed, before → after ("6,984 → 3,492 ETH", "liq 4.8% → 21%").
   */
  lines?: string[]
  /** Accepted but not finished yet (a wallet waiting for its approval): never shown as Done. */
  pending?: boolean
  /** No answer reached Sōba (a timeout, a dropped connection): it may still have gone through. */
  unknown?: boolean
  /** It waits at the venue (a limit, a stop entry, a TWAP) rather than filled now. */
  resting?: boolean
  /**
   * Finer than ok: `partial` (some of it went through), `rejected` (sent, and
   * the venue said no), `accepted` (taken, final state not read yet). The
   * Result's status word comes from it (final spec, "Result, per outcome").
   */
  outcome?: 'partial' | 'rejected' | 'accepted'
  /** What the venue reports as filled, in the instrument's units (a close). */
  filled?: number
  /** The average price it filled at, as the venue reports it. */
  avgPrice?: number
  /** P/L a close realized: the venue's own after fees when it reported it, else an estimate. */
  pnlUsd?: number
  /** `pnlUsd` is the venue's closed P/L minus its fee, not an estimate. */
  pnlAfterFees?: boolean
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
