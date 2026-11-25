import type { Mode } from './card'
import type { VenueId } from './venues'

/**
 * One normalised shape for every venue, so the cards, the website dashboard,
 * alerts and voice never care whether a position came from Hyperliquid or Bybit.
 * Plain types (no schema library): the website imports them too.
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

/** A spot holding: coins held rather than positions (Coinbase, Hyperliquid spot). */
export interface Holding {
  asset: string
  amount: number
  valueUsd: number
  /** Wallets: the chain it sits on ("Base", "TON testnet"), when there are several. */
  network?: string
  /** EVM wallets on mainnet: what it cost (Nansen's average cost × amount), and value minus cost. */
  costUsd?: number
  pnlUsd?: number
}

/**
 * A holding in a prediction market: shares of one outcome, each paying $1 if
 * that outcome wins. Prices are 0–1 (the market's odds).
 */
export interface PredictionPosition {
  connectionId: string
  venue: VenueId
  mode: Mode
  /** The outcome's order-book token id: unique within a connection, used in ids. */
  tokenId: string
  conditionId: string
  /** The market question, as the venue words it. */
  title: string
  slug: string
  /** The outcome held: "Yes", "No", or a named outcome. */
  outcome: string
  shares: number
  /** Average price paid per share (0–1). */
  avgPrice: number
  /** Current price per share (0–1), live from the order book when streaming. */
  price: number
  valueUsd: number
  costUsd: number
  pnlUsd: number
  /** PnL as a fraction of cost (0.069 = +6.9%). */
  pnlPct: number
  /** When the market is scheduled to end, if known (ms since epoch). */
  endsAt: number | null
  /** Resolved in this holding's favour: shares can be redeemed for $1 on the venue. */
  redeemable: boolean
  /** This connection holds a working trading key, so the card can offer trades. */
  canTrade: boolean
  asOf: number
}

/**
 * How a connection's data is doing right now:
 * connecting (no data yet), live (fresh), stale (no news for a while),
 * error (the venue refused or is unreachable; `lastError` says why).
 */
export type ConnectionHealth = 'connecting' | 'live' | 'stale' | 'error'

/** One connected app in the portfolio: its health, its money and what it holds. */
export interface PortfolioConnection {
  connectionId: string
  venue: VenueId
  mode: Mode
  /** Public account reference (wallet address or exchange account label). */
  accountRef: string
  health: ConnectionHealth
  lastError: string | null
  /** Total value (equity) in USD, if the venue reports it. */
  valueUsd: number | null
  freeUsd: number | null
  /** Open (unrealised) PnL across its positions and bets. */
  pnlUsd: number
  /** Sōba can act on this connection from the glasses. */
  canTrade: boolean
  positions: Position[]
  predictions: PredictionPosition[]
  holdings: Holding[]
  /** When this data was read (ms since epoch); null until the first read. */
  asOf: number | null
}

/** Everything the user holds in the current mode (Live or Practice). */
export interface Portfolio {
  mode: Mode
  /** A read-only public demo, not the viewer's own money. */
  demo: boolean
  totals: {
    valueUsd: number | null
    pnlUsd: number
    positions: number
    predictions: number
    apps: number
  }
  connections: PortfolioConnection[]
  asOf: number
}

export const HISTORY_RANGES = ['1d', '1w', '1m', 'all'] as const
export type HistoryRange = (typeof HISTORY_RANGES)[number]

/** [time in ms since epoch, value in USD] */
export type SeriesPoint = [t: number, v: number]

export interface ConnectionHistory {
  connectionId: string
  venue: VenueId
  /** Value on the range's grid; null before this app's history starts. */
  value: (number | null)[]
  /** PnL over the range on the same grid, starting at 0. */
  pnl: (number | null)[]
  /**
   * Where the PnL comes from: the venue's own PnL history, or the change in
   * value since the range began (exchanges offer no PnL history, so deposits
   * there count as gains).
   */
  pnlSource: 'venue' | 'value-change'
}

/** Value and PnL over a range, on one shared time grid. */
export interface PortfolioHistory {
  range: HistoryRange
  mode: Mode
  /** Grid times (ms). The last one is "now". */
  t: number[]
  value: (number | null)[]
  pnl: (number | null)[]
  connections: ConnectionHistory[]
  /** PnL over the whole range, and as a share of the value at its start. */
  change: { usd: number | null; pct: number | null }
}

/** One market in the landing ticker. */
export interface TickerQuote {
  symbol: string
  price: number
  /** Change over the last 24 hours as a fraction (0.021 = +2.1%), if known. */
  changePct: number | null
}

/** The live strip on the landing page: real mids, plus one headline prediction market. */
export interface Ticker {
  quotes: TickerQuote[]
  market: {
    title: string
    outcome: string
    /** Odds as a price 0–1. */
    price: number
    /** Change in odds over 24 hours, in price points (0.04 = up 4¢). */
    change: number | null
    url: string
  } | null
  at: number
}
