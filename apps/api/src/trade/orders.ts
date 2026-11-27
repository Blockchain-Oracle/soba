import type { Action } from '@soba/core'
import { type Condition, condition, entryRules, type OrderType, type VenueId } from '@soba/core'
import { formatUsdPrice } from '@soba/glass-format'
import { predictionTradable } from '../cards/predictions'
import type { FundAction } from '../money/fund'
import type {
  BetOrder,
  EarnOrder,
  OpenOrder,
  Position,
  PredictionAction,
  PredictionPosition,
  SwapOrder,
  TransferOrder,
  VenueAction,
  VenueOrder,
} from '../venues/types'

/**
 * A trade Sōba can run, however it was asked for: a preset on the lens, a
 * spoken command, or the website. Each surface builds one of these; the engine
 * checks it against live state, words it, holds it for its confirm, and runs it
 * through the same guard.
 */
export type TradeOrder =
  | { kind: 'venue'; connectionId: string; action: VenueAction }
  | { kind: 'prediction'; connectionId: string; action: PredictionAction }
  /** A new bet on any open market (Polymarket), as reviewed. */
  | { kind: 'bet'; connectionId: string; order: BetOrder }
  | { kind: 'open'; connectionId: string; order: OpenOrder }
  | { kind: 'cancel'; connectionId: string; order: VenueOrder }
  | { kind: 'swap'; connectionId: string; order: SwapOrder; quote: string }
  | { kind: 'transfer'; connectionId: string; order: TransferOrder }
  /** Into or out of an Earn product (plan R4-6), as reviewed. */
  | { kind: 'earn'; connectionId: string; order: EarnOrder }
  /** Money to where the app trades: its practice top-up, or Funding → trading (`36-` §6). */
  | { kind: 'fund'; connectionId: string; action: FundAction }
  /** From a wallet to an address typed on the website; `valueUsd` counts against the per-order cap. */
  | {
      kind: 'walletSend'
      connectionId: string
      send: { network: string; asset: string; to: string; amount: number; valueUsd: number }
    }

/** The stop distance a person can pick, in percent of the mark price. */
export const STOP_RANGE_PCT = { min: 0.1, max: 50 } as const

/**
 * Money an order puts at risk, in USD. Closing, stops and selling only reduce
 * risk, so they never count against the per-order limit (a cap must never
 * block getting out).
 */
export function riskUsd(order: TradeOrder): number {
  switch (order.kind) {
    case 'venue':
      return order.action.kind === 'margin' ? Math.max(0, order.action.deltaUsd) : 0
    case 'prediction':
      return order.action.kind === 'buy' ? order.action.usd : 0
    case 'bet':
      return order.order.usd
    // A new position puts its margin at risk; reducing one puts nothing.
    case 'open':
      return order.order.reduceOnly ? 0 : order.order.sizeUsd / Math.max(1, order.order.leverage)
    case 'cancel':
      return 0
    // Buying a coin puts the dollars at risk; selling back to the quote coin, or moving your own money, doesn't.
    case 'swap':
      return order.order.sell === order.quote ? order.order.amountUsd : 0
    case 'transfer':
    case 'fund':
      return 0
    // Earn products can lose (HLP trades); what goes in counts against the cap. Taking out never does.
    case 'earn':
      return order.order.action === 'deposit' ? earnUsd(order.order) : 0
    // Money leaving the wallet for someone else is at risk in full.
    case 'walletSend':
      return order.send.valueUsd
  }
}

/**
 * What the position's state allows (the values themselves are checked where
 * they were typed or spoken). Returns the reason in plain words, or null.
 */
export function checkVenueAction(p: Position, action: VenueAction): string[] | null {
  switch (action.kind) {
    case 'close':
      return null
    case 'margin':
      return p.marginMode === 'isolated'
        ? null
        : [`${p.symbol} uses cross margin`, 'Margin moves on isolated ones only']
    case 'stop':
      return p.stopPrice === null
        ? null
        : [`${p.symbol} has a stop at ${formatUsdPrice(p.stopPrice)}`, 'Clear it first']
    case 'clearStop':
      return p.stopPrice === null ? [`${p.symbol} has no stop to clear`] : null
    case 'target':
      return p.takeProfitPrice === null
        ? null
        : [`${p.symbol} has a target at ${formatUsdPrice(p.takeProfitPrice)}`, 'Clear it first']
    case 'clearTarget':
      return p.takeProfitPrice === null ? [`${p.symbol} has no target to clear`] : null
    case 'leverage':
      return Math.round(p.leverage) === action.leverage
        ? [`${p.symbol} is already at ${action.leverage}x`]
        : null
  }
}

/**
 * A new order against the price now: limits on the right side of the market
 * would fill at once (a market order in disguise), stops on the wrong side
 * would fire at once, and a target or stop must sit on its own side of the
 * entry. Returns the reason in plain words, or null.
 */
export function checkOpenOrder(order: OpenOrder, mark: number): string[] | null {
  const isBuy = order.side === 'long'
  const entry = order.orderType === 'limit' || order.orderType === 'stop' ? (order.price ?? mark) : mark
  if (order.orderType === 'stop' && order.price !== undefined) {
    if (isBuy ? order.price <= mark : order.price >= mark)
      return [
        `A stop ${isBuy ? 'buy' : 'sell'} waits ${isBuy ? 'above' : 'below'} the price`,
        `Now ${formatUsdPrice(mark)}`,
      ]
  }
  if (order.takeProfit !== null && (isBuy ? order.takeProfit <= entry : order.takeProfit >= entry))
    return [
      `The target goes ${isBuy ? 'above' : 'below'} ${formatUsdPrice(entry)}`,
      'It takes profit, so past the entry',
    ]
  if (order.stop !== null && (isBuy ? order.stop >= entry : order.stop <= entry))
    return [
      `The stop goes ${isBuy ? 'below' : 'above'} ${formatUsdPrice(entry)}`,
      'It limits the loss, so short of the entry',
    ]
  return null
}

export function checkPredictionAction(b: PredictionPosition): string[] | null {
  if (predictionTradable(b)) return null
  return [
    b.mode === 'live' ? 'Trading is off for this bet' : 'On Testnet, Polymarket is read-only',
    b.redeemable ? 'It won: redeem it on Polymarket' : 'Turn on trading on the website',
  ]
}

/**
 * A new order this venue can't take from Sōba (core `ENTRY_RULES`), in two
 * short lines for the lens, or null. The website offers only what passes; this
 * is the same check for voice, shortcuts and stale tickets.
 */
export function entryRefusal(
  venue: VenueId,
  o: {
    orderType: OrderType
    marginMode?: 'cross' | 'isolated'
    reduceOnly?: boolean
    takeProfit: number | null
    stop: number | null
  },
): Condition | null {
  const rules = entryRules(venue)
  if (!rules.types.includes(o.orderType)) return condition('order-type', venue, 'real')
  if (o.marginMode === 'isolated' && !o.reduceOnly && !rules.isolated)
    return condition('account-margin', venue, 'real')
  if ((o.takeProfit !== null || o.stop !== null) && !rules.protects.includes(o.orderType))
    return condition('entry-protection', venue, 'real')
  return null
}

/** Over the user's per-order limit: the reason, or null. */
export function overLimit(riskUsdValue: number, maxOrderUsd: number): string[] | null {
  if (riskUsdValue <= maxOrderUsd) return null
  return [`Over your $${maxOrderUsd.toLocaleString('en-US')} limit per order`, 'Change it in Settings']
}

/** What an Earn move is worth in USD, priced like the product's position (USDC is a dollar). */
export function earnUsd(order: EarnOrder): number {
  const { product, amount } = order
  const unit =
    product.position && product.position.amount > 0
      ? product.position.valueUsd / product.position.amount
      : null
  return amount * (unit ?? (['USDC', 'USDT'].includes(product.asset) ? 1 : 0))
}

export function actionForVenue(action: VenueAction): Action {
  if (action.kind === 'clearStop') return 'stop'
  if (action.kind === 'clearTarget') return 'target'
  return action.kind
}
export function actionForOrder(order: TradeOrder): Action {
  if (order.kind === 'venue') return actionForVenue(order.action)
  if (order.kind === 'prediction') return 'bet'
  if (order.kind === 'transfer') return 'move'
  if (order.kind === 'fund') return order.action.kind === 'topup' ? 'deposit' : 'move'
  if (order.kind === 'walletSend') return 'send'
  return order.kind
}

/**
 * One line for a position action while it's on its way ("Close 50% BTC long"):
 * the Activity row says it until the app answers, and an Unknown keeps it.
 */
export function venueActionLabel(action: VenueAction, position: Position): string {
  const what = `${position.symbol} ${position.side}`
  switch (action.kind) {
    case 'close':
      return action.percent >= 100 ? `Close ${what}` : `Close ${action.percent}% ${what}`
    case 'margin':
      return `${action.deltaUsd >= 0 ? 'Add' : 'Remove'} $${Math.abs(action.deltaUsd)} margin · ${what}`
    case 'stop':
      return `Stop on ${what}`
    case 'clearStop':
      return `Remove the stop · ${what}`
    case 'target':
      return `Target on ${what}`
    case 'clearTarget':
      return `Remove the target · ${what}`
    case 'leverage':
      return `Leverage ${action.leverage}x · ${what}`
  }
}
