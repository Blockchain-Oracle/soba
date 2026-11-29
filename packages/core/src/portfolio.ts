import type { Mode } from './card'
import type { Action, Login } from './graph'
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
  /**
   * Decimals the venue takes for an order's size here (Hyperliquid's szDecimals).
   * A read-back shows and sends quantities at exactly this precision.
   */
  sizeDecimals?: number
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
  /** Existing reduce-only take-profit, if any. */
  takeProfitPrice: number | null
  /** Fresh venue evidence of enough closing stops ahead of liquidation. Never a fill guarantee. */
  protectionBeforeLiquidation?: { triggerPrice: number; size: number; validUntil: number }
  /** A provider-verified native stop covering this whole position (for example Bybit Full). */
  fullPositionStop?: number
  /** Private position observation time; public mark ticks do not advance it. */
  positionReadAt?: number
  asOf: number
}

/**
 * An order waiting at a venue: a limit to open or add, a stop or a target on a
 * position, or a TWAP still working. Cancel it by `orderId`.
 */
export interface VenueOrder {
  connectionId: string
  venue: VenueId
  mode: Mode
  /** The venue's id for it (a TWAP's id for a TWAP). */
  orderId: string
  symbol: string
  instrument: string
  side: 'buy' | 'sell'
  kind: 'limit' | 'stop' | 'target' | 'twap'
  /** Limit price; null for market-style triggers and TWAPs. */
  price: number | null
  /** The price that sets a stop or target off. */
  triggerPrice: number | null
  /** Provider evidence of how a triggered order executes; unknown cannot suppress a risk warning. */
  triggerExecution?: 'market' | 'limit' | 'unknown'
  /** What is left to fill, in the coin. */
  size: number
  /** For a TWAP: how much has filled so far, in the coin. */
  filled?: number
  /** For a TWAP: how long it runs, in minutes. */
  minutes?: number
  reduceOnly: boolean
  /** The provider explicitly says this trigger closes the whole position (not an unknown size). */
  closesPosition?: boolean
  placedAt: number
  /** A bet waiting at Polymarket: what it's on (`symbol` is the outcome, `size` the shares left). */
  bet?: { question: string; outcome: string; tokenId: string; slug: string | null }
  /** False when Sōba can't cancel it (placed on Polymarket itself: only the owner can). */
  cancellable?: boolean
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
  /** The event it belongs to (its page on Sōba and Polymarket), when the venue says. */
  eventSlug?: string | null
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

/** A network a wallet swaps on, as the swap page offers it. */
export interface SpotNetwork {
  key: string
  name: string
  quote: string
  coins: string[]
  /** Only the native coin sells here. */
  nativeOnly: boolean
}

/**
 * The wallet network the lens offers swaps on: the one where the most money
 * that can swap sits (its quote coin and its coins). The website's lens
 * preview uses the same rule, so it shows what the glasses will.
 */
export function lensSwapNetwork<N extends SpotNetwork>(networks: N[], holdings: Holding[]): N | null {
  let best: N | null = null
  let bestValue = 0
  for (const network of networks) {
    const value = holdings
      .filter(
        (h) => h.network === network.name && (h.asset === network.quote || network.coins.includes(h.asset)),
      )
      .reduce((sum, h) => sum + h.valueUsd, 0)
    if (value > bestValue) {
      best = network
      bestValue = value
    }
  }
  return best
}

/** One connected app in the portfolio: its health, its money and what it holds. */
export interface PortfolioConnection {
  connectionId: string
  venue: VenueId
  mode: Mode
  /** Public account reference (wallet address or exchange account label). */
  accountRef: string
  /** The Sōba demo wallet (`DEMO_WALLET_NAME`): Sōba holds its keys and signs; shown by this name, not the app's. */
  name?: string
  custody?: 'server'
  health: ConnectionHealth
  lastError: string | null
  /** Total value (equity) in USD, if the venue reports it. */
  valueUsd: number | null
  freeUsd: number | null
  /**
   * Money readiness for its main job: absent while
   * ready or while the balance is still being read. `short` is its Home chip
   * ("all on spot"), `copy` the line with `fixCopy` its fix.
   */
  money?: { state: string; short: string | null; copy: string; fixCopy: string | null }
  /** Open (unrealised) PnL across its positions and bets. */
  pnlUsd: number
  /** Sōba can act on this connection from the glasses. */
  login: Login
  /** Allowed website actions, derived from the graph. Other surfaces evaluate their own gaps. */
  can: Action[]
  positions: Position[]
  predictions: PredictionPosition[]
  holdings: Holding[]
  /** Orders waiting at the venue (limits, stops, targets, TWAPs). */
  orders: VenueOrder[]
  /** Spot swaps here: the coin pairs trade against, and the coins offered (popular and held first). */
  spot?: {
    quote: string
    coins: string[]
    /** Wallets: each network that swaps, with its own quote coin and coins. */
    networks?: SpotNetwork[]
    /** Why swaps are off here right now (two lines), when they are. */
    off?: string[]
  }
  /** Wallets: the address to receive at ("0x…" on EVM, "UQ…" on TON) and the networks it sends and receives on. */
  receive?: { address: string; networks: { key: string; name: string; coins: string[] }[] }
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

/** A perp market on Hyperliquid, for the Markets page (one network: Live is mainnet, Practice Testnet). */
export interface PerpMarket {
  symbol: string
  price: number
  /** Since yesterday's price, as a fraction (0.021 = +2.1%). */
  change24h: number | null
  volume24hUsd: number
  /** The funding rate for the hour, as a fraction (positive: longs pay shorts). */
  fundingHourly: number
  openInterestUsd: number
  maxLeverage: number
  /** Some coins trade isolated margin only. */
  onlyIsolated: boolean
  /** The last 24 hourly closes, for the busiest coins (null while not read yet). */
  spark: number[] | null
}
