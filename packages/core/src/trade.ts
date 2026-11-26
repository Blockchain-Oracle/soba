import { z } from 'zod'
import { BETS } from './bets'
import type { Mode } from './card'

/**
 * Trading from Sōba, on any surface (website, glasses, voice). Every trade
 * goes the same way: prepare (check it, word it) → the user reads it back →
 * confirm (once) → a receipt in Activity and Telegram.
 */

export const TRADE = {
  /** Choices for the most one order may put at risk (Settings). */
  maxOrderChoices: [100, 250, 500, 1_000, 2_500, 5_000],
  /** The default cap: the same as the spoken-dollar limit voice always had. */
  defaultMaxOrderUsd: 1_000,
  /** A prepared ticket waits this long for its confirm, then it must be prepared again. */
  ticketTtlMs: 2 * 60_000,
  /** Tickets a user can hold at once (older ones drop first). */
  maxTickets: 20,
} as const

/** How a new order enters: now, at a price, when a price is crossed, or spread over minutes. */
export const ORDER_TYPES = ['market', 'limit', 'stop', 'twap'] as const
export type OrderType = (typeof ORDER_TYPES)[number]

/** How a new position can enter on one venue. */
export interface EntryRules {
  types: readonly OrderType[]
  /** Isolated margin can be picked per order. */
  isolated: boolean
  /** The entries that carry a take-profit and stop with them. */
  protects: readonly OrderType[]
}

/**
 * Entry rules per venue, from each API (CCXT for the exchanges):
 * - TWAPs run on Hyperliquid only.
 * - Bybit's Unified account sets cross or isolated for the whole account, so
 *   Sōba opens there in cross.
 * - Binance adds a take-profit and stop as separate orders after a fill, so a
 *   resting Binance entry gets its stop once it fills; Bybit and OKX attach
 *   them to the order itself.
 */
export const ENTRY_RULES: Record<'hyperliquid' | 'binance' | 'bybit' | 'okx', EntryRules> = {
  hyperliquid: { types: ORDER_TYPES, isolated: true, protects: ['market', 'limit', 'stop'] },
  binance: { types: ['market', 'limit', 'stop'], isolated: true, protects: ['market'] },
  bybit: { types: ['market', 'limit', 'stop'], isolated: false, protects: ['market', 'limit', 'stop'] },
  okx: { types: ['market', 'limit', 'stop'], isolated: true, protects: ['market', 'limit', 'stop'] },
}
const MARKET_ONLY: EntryRules = { types: ['market'], isolated: false, protects: [] }

export const entryRules = (venue: string): EntryRules =>
  ENTRY_RULES[venue as keyof typeof ENTRY_RULES] ?? MARKET_ONLY

/** Opening and managing positions (Hyperliquid's own limits, from its docs). */
export const OPEN = {
  /** Highest leverage any coin allows; each coin's own cap is checked on the server. */
  maxLeverage: 50,
  /** Hyperliquid refuses orders worth less than this. */
  minOrderUsd: 10,
  /** A TWAP runs from 5 minutes to a day (the SDK's range). */
  twapMinutes: { min: 5, max: 1440 },
  twapChoices: [5, 15, 30, 60, 240],
  /** A take-profit or stop can sit this far from the price at most. */
  maxDistancePct: 90,
} as const

/** Hyperliquid coin names: "ETH", "kPEPE", "1000BONK". */
export const COIN_SYMBOL = /^[A-Za-z0-9]{1,16}$/

/** What a login can do from Sōba right now. */
export const ABILITIES = [
  /** Close, add or remove margin, set or clear a stop on open positions. */
  'manage',
  /** Open new positions. */
  'open',
  /** Sell or buy more of a bet. */
  'bet',
  /** Send to a saved contact (wallets; approved in the wallet app). */
  'send',
  /** Swap a coin for the venue's quote coin, or back (spot). */
  'swap',
  /** Move the quote coin between this account's own spot and perps balances. */
  'move',
  /** Show where to send coins to fund this account. */
  'deposit',
] as const
export type Ability = (typeof ABILITIES)[number]

export interface Capabilities {
  can: Ability[]
  /** Why this login can't trade, in plain words (null when it can, or when it never trades). */
  off: string | null
}

export const TradeLimitsSchema = z.object({
  maxOrderUsd: z.number().refine((v) => (TRADE.maxOrderChoices as readonly number[]).includes(v), {
    message: `Pick one of ${TRADE.maxOrderChoices.join(', ')}`,
  }),
})
export type TradeLimits = z.infer<typeof TradeLimitsSchema>

const connectionId = z.string().min(1).max(64)
const position = { connectionId, instrument: z.string().min(1).max(64), side: z.enum(['long', 'short']) }
const percent = z
  .number('Pick a share')
  .int('Pick a whole percent from 1 to 100')
  .min(1, 'Pick a whole percent from 1 to 100')
  .max(100, 'Pick a whole percent from 1 to 100')

/**
 * A new order from the trade ticket: a size in dollars (the position's value)
 * at a leverage, entering at market, at a limit, when a stop price is crossed,
 * or as a TWAP; optionally with a take-profit and a stop attached.
 */
export const OpenRequestSchema = z
  .object({
    kind: z.literal('open'),
    connectionId,
    symbol: z.string().regex(COIN_SYMBOL, 'Unknown coin'),
    side: z.enum(['long', 'short']),
    orderType: z.enum(ORDER_TYPES),
    sizeUsd: z.number('Pick a size').positive('Pick a size').max(10_000_000, 'That’s too big'),
    leverage: z
      .number('Pick a leverage')
      .int('Pick a whole number')
      .min(1, 'Pick at least 1x')
      .max(OPEN.maxLeverage, `Pick up to ${OPEN.maxLeverage}x`),
    marginMode: z.enum(['cross', 'isolated']),
    /** The limit price (limit) or the price that sets it off (stop). */
    price: z.number().positive('Pick a price').optional(),
    twapMinutes: z
      .number()
      .int()
      .min(OPEN.twapMinutes.min, `At least ${OPEN.twapMinutes.min} minutes`)
      .max(OPEN.twapMinutes.max, 'At most a day')
      .optional(),
    /** Only make an existing position smaller. */
    reduceOnly: z.boolean().default(false),
    takeProfit: z.number().positive('Pick a price').nullable().default(null),
    stopLoss: z.number().positive('Pick a price').nullable().default(null),
  })
  .superRefine((o, ctx) => {
    const need = (message: string, path: string) => ctx.addIssue({ code: 'custom', message, path: [path] })
    if ((o.orderType === 'limit' || o.orderType === 'stop') && o.price === undefined)
      need(o.orderType === 'limit' ? 'Pick a limit price' : 'Pick a stop price', 'price')
    if (o.orderType === 'twap' && o.twapMinutes === undefined) need('Pick how long', 'twapMinutes')
    if ((o.orderType === 'twap' || o.reduceOnly) && (o.takeProfit !== null || o.stopLoss !== null))
      need('Targets and stops go on new positions only', 'takeProfit')
    if (o.sizeUsd < OPEN.minOrderUsd) need(`At least $${OPEN.minOrderUsd}`, 'sizeUsd')
  })
export type OpenRequest = z.infer<typeof OpenRequestSchema>

/** Swaps: the coins Sōba offers (where the venue lists them), the smallest one, and the most per swap. */
export const SWAP = {
  coins: ['HYPE', 'UBTC', 'UETH', 'USOL', 'PURR', 'BTC', 'ETH', 'SOL'],
  minUsd: 10,
  maxUsd: 100_000,
} as const

/**
 * A spot coin's price history on the swap page, per range: which candles and
 * how many (a day of 15-minute closes, a week of hours, a month of 4 hours).
 */
export const SPOT_CHART = {
  '1d': { interval: '15m', count: 96, ms: 15 * 60_000 },
  '1w': { interval: '1h', count: 168, ms: 60 * 60_000 },
  '1m': { interval: '4h', count: 180, ms: 4 * 60 * 60_000 },
} as const
export type SpotChartRange = keyof typeof SPOT_CHART
export const SPOT_CHART_RANGES = Object.keys(SPOT_CHART) as SpotChartRange[]

/** One close on a spot chart: when, and the price in the quote coin. */
export interface SpotPoint {
  t: number
  price: number
}

const amountUsd = z
  .number('Pick an amount')
  .min(SWAP.minUsd, `At least $${SWAP.minUsd}`)
  .max(SWAP.maxUsd, 'That’s too big')

/** A trade the website asks for. The server checks it against live state before wording it. */
export const TradeRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('close'), ...position, percent }),
  z.object({
    kind: z.literal('margin'),
    ...position,
    deltaUsd: z
      .number('Pick an amount')
      .int('Pick whole dollars')
      .refine((v) => v !== 0, 'Pick an amount'),
  }),
  z.object({
    kind: z.literal('stop'),
    ...position,
    distancePct: z
      .number('Pick a distance')
      .min(0.1, 'Pick at least 0.1%')
      .max(50, 'Pick a stop up to 50% away'),
  }),
  z.object({ kind: z.literal('clearStop'), ...position }),
  z.object({
    kind: z.literal('target'),
    ...position,
    distancePct: z
      .number('Pick a distance')
      .min(0.1, 'Pick at least 0.1%')
      .max(OPEN.maxDistancePct, `Pick a target up to ${OPEN.maxDistancePct}% away`),
  }),
  z.object({ kind: z.literal('clearTarget'), ...position }),
  z.object({
    kind: z.literal('leverage'),
    ...position,
    leverage: z
      .number('Pick a leverage')
      .int('Pick a whole number')
      .min(1, 'Pick at least 1x')
      .max(OPEN.maxLeverage, `Pick up to ${OPEN.maxLeverage}x`),
  }),
  z.object({ kind: z.literal('cancel'), connectionId, orderId: z.string().min(1).max(40) }),
  OpenRequestSchema,
  /** Sell one coin for another (one side is the venue's quote coin), sized in dollars of what's sold. */
  z.object({
    kind: z.literal('swap'),
    connectionId,
    sell: z.string().regex(COIN_SYMBOL, 'Unknown coin'),
    buy: z.string().regex(COIN_SYMBOL, 'Unknown coin'),
    amountUsd,
    /** Wallets only: the network the swap runs on ("base", "sepolia", "ton"). */
    network: z
      .string()
      .regex(/^[a-z0-9-]{1,32}$/, 'Unknown network')
      .optional(),
  }),
  /** Send from a connected wallet to any address, approved in the wallet. */
  z.object({
    kind: z.literal('send'),
    connectionId,
    network: z.string().regex(/^[a-z0-9-]{1,32}$/, 'Unknown network'),
    asset: z.string().regex(COIN_SYMBOL, 'Unknown coin'),
    to: z.string().trim().min(10, 'Paste an address').max(120, 'That address is too long'),
    amount: z.number('Enter an amount').positive('Enter an amount').max(1e12, 'That’s too big'),
  }),
  /** Move the quote coin between this account's own spot and perps balances. */
  z.object({ kind: z.literal('transfer'), connectionId, to: z.enum(['spot', 'perps']), amountUsd }),
  /**
   * Into or out of an Earn product on the app the coins are in (plan R4-6), in
   * the product's asset; `all` takes out the whole position.
   */
  z.object({
    kind: z.literal('earn'),
    connectionId,
    product: z.string().regex(/^[A-Za-z0-9:_-]{1,60}$/, 'Unknown product'),
    action: z.enum(['deposit', 'withdraw', 'faucet']),
    amount: z.number('Enter an amount').positive('Enter an amount').max(1e12, 'That’s too big'),
    all: z.boolean().optional(),
  }),
  z.object({ kind: z.literal('sellBet'), connectionId, tokenId: z.string().min(1).max(100), percent }),
  z.object({
    kind: z.literal('buyBet'),
    connectionId,
    tokenId: z.string().min(1).max(100),
    usd: z.number('Pick an amount').int('Pick whole dollars').min(1, 'Pick at least $1'),
  }),
  /**
   * A new bet on any open Polymarket market: the event (to find the market),
   * the outcome's token, whole dollars, and an optional limit price (0–1) that
   * makes it rest at Polymarket until it fills or is cancelled.
   */
  z.object({
    kind: z.literal('placeBet'),
    connectionId,
    slug: z.string().regex(/^[a-z0-9-]{1,200}$/, 'Unknown market'),
    tokenId: z.string().regex(/^\d{1,90}$/, 'Unknown outcome'),
    usd: z
      .number('Pick an amount')
      .int('Pick whole dollars')
      .min(BETS.minUsd, `Pick at least $${BETS.minUsd}`)
      .max(BETS.maxUsd, 'That’s too big'),
    limitPrice: z.number().gt(0, 'Pick a price').lt(1, 'Pick a price under $1').optional(),
  }),
])
export type TradeRequest = z.infer<typeof TradeRequestSchema>

/** A checked trade waiting for its confirm: the same words the lens shows on its read-back. */
export interface TicketView {
  id: string
  /** The app it runs on ("Hyperliquid"). */
  title: string
  mode: Mode
  /** One line: "Close 50% of ETH short 5x". */
  label: string
  /** Up to 4 lines under it: sizes, prices, where. */
  readBack: string[]
  expiresAt: number
}

/** What happened when a ticket was confirmed. */
export interface TradeReceipt {
  ok: boolean
  title: string
  headline: string
  detail?: string
}
