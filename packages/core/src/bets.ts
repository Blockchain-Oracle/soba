/**
 * Polymarket discovery (plan R4-4): events and their markets as the website,
 * the lens and voice show them. Polymarket lists events; an event holds one
 * market ("Will X happen?", Yes/No) or several ("Fed decision in December?":
 * one market per outcome). Prices are 0–1 (the outcome's odds).
 */

export interface BetOutcome {
  /** "Yes", "No", or a named side ("Ryo Ono"). */
  name: string
  /** The CLOB token this outcome trades as. */
  tokenId: string
  /** Its price now, 0–1 (the odds Polymarket shows). */
  price: number
  /** What one share costs to buy now (the best ask), when the book has one. */
  buy: number | null
}

export interface BetMarket {
  id: string
  conditionId: string
  /** The market's own question. */
  question: string
  /** In a many-outcome event, this market's short label ("25 bps cut"). */
  label: string | null
  outcomes: BetOutcome[]
  /** Polymarket takes orders on it now (a live match can pause it). */
  acceptingOrders: boolean
  closed: boolean
  endsAt: number | null
  volume24hUsd: number
  /** The first outcome's change over 24 hours, in price points (0.05 = 5¢). */
  change24h: number | null
  /** The smallest order, in shares, and the price step. */
  minShares: number
  tick: number
  negRisk: boolean
}

export interface BetEvent {
  id: string
  slug: string
  title: string
  image: string | null
  endsAt: number | null
  volume24hUsd: number
  closed: boolean
  /** Its main categories, as Polymarket tags them. */
  tags: string[]
  /** How it resolves, in Polymarket's words (event pages only; lists leave it out). */
  rules?: string | null
  markets: BetMarket[]
}

export const BET_VIEWS = ['trending', 'ending', 'new'] as const
export type BetView = (typeof BET_VIEWS)[number]

/** Polymarket's main categories (their tag slugs), the ones its own front page offers. */
export const BET_CATEGORIES = [
  { slug: 'politics', label: 'Politics' },
  { slug: 'sports', label: 'Sports' },
  { slug: 'crypto', label: 'Crypto' },
  { slug: 'finance', label: 'Finance' },
  { slug: 'economy', label: 'Economy' },
  { slug: 'geopolitics', label: 'Geopolitics' },
  { slug: 'tech', label: 'Tech' },
  { slug: 'pop-culture', label: 'Culture' },
  { slug: 'world', label: 'World' },
] as const
export type BetCategory = (typeof BET_CATEGORIES)[number]['slug']

/** A bet chart's ranges, and the CLOB's interval and point spacing (minutes) for each. */
export const BET_CHART = {
  '1d': { interval: '1d', fidelity: 15 },
  '1w': { interval: '1w', fidelity: 60 },
  '1m': { interval: '1m', fidelity: 360 },
  all: { interval: 'max', fidelity: 1440 },
} as const
export type BetChartRange = keyof typeof BET_CHART
export const BET_CHART_RANGES = Object.keys(BET_CHART) as BetChartRange[]

export interface BetPoint {
  /** Unix ms. */
  t: number
  /** Price 0–1. */
  p: number
}

export const BETS = {
  /** Events in one list. */
  pageSize: 30,
  /** Lists change slowly; one read serves everyone this long. */
  listTtlMs: 30_000,
  /** One event's odds: fresh enough for a bet page's first paint (the page then streams). */
  eventTtlMs: 10_000,
  historyTtlMs: 60_000,
  /** A bet's size on the website, in USD. */
  minUsd: 1,
  maxUsd: 10_000,
  /**
   * How far the worst fill may move between the read-back and the confirm:
   * 5% of the reviewed price, at least 1¢. Past it, the bet is reviewed again.
   */
  priceMoveShare: 0.05,
  priceMoveMin: 0.01,
} as const

/** A coin on a chain that Polymarket's Bridge turns into pUSD for the wallet. */
export interface BetDepositAsset {
  chain: string
  chainId: string
  symbol: string
  /** Which of the wallet's bridge addresses it goes to. */
  kind: 'evm' | 'svm' | 'btc' | 'tron'
  /** The Bridge ignores less than this (USD). */
  minUsd: number | null
}

/** Funding a Polymarket wallet: its own bridge addresses and what they take. */
export interface BetDeposit {
  /** The Polymarket wallet credited. */
  wallet: string
  addresses: Partial<Record<BetDepositAsset['kind'], string>>
  assets: BetDepositAsset[]
}

/** What a market bet of some dollars buys now, from the order book. */
export interface BetQuote {
  shares: number
  /** The average price paid, and the highest level it reaches. */
  avgPrice: number
  worstPrice: number
}
