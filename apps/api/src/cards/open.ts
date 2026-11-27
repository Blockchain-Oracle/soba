import {
  type CardAction,
  type CardLine,
  GLYPH,
  type Mode,
  modeLabelFor,
  type Presets,
  VENUES,
  type VenueId,
} from '@soba/core'
import { glanceQty, lensSafe } from '@soba/glass-format'
import { reviewPrice } from '../trade/terms'
import type { OpenOrder, VenueOrder } from '../venues/types'
import { formatQty, formatUsd, formatUsdPrice } from './numbers'

/**
 * The words for a new order and for cancelling one: the same on the website's
 * read-back, the lens and a spoken ticket. Three lines at most before "where".
 */

export function where(venue: VenueId, mode: Mode, extra?: string, account?: string): CardLine {
  // The account by name when there are two on this venue ("Hyperliquid · …4f2a"); the network is in the header.
  return {
    text: account
      ? [account, extra].filter(Boolean).join(` ${GLYPH.dot} `)
      : [VENUES[venue].name, modeLabelFor(venue, mode), extra].filter(Boolean).join(` ${GLYPH.dot} `),
    tone: 'dim',
  }
}

const pctFrom = (price: number, from: number, digits = 1) =>
  `${price >= from ? '+' : '−'}${Math.abs(((price - from) / from) * 100).toFixed(digits)}%`

/** Characters on a lens body line. */
const LENS_LINE = 40

/** "Long BTC 5x" and its read-back, from the order and the price now. */
export function openWords(
  order: OpenOrder,
  ctx: {
    mark: number
    venue: VenueId
    mode: Mode
    account?: string
    /** The side already held in this coin there: the read-back says the order adds to it or cuts it. */
    held?: 'long' | 'short'
    /** How much of the coin is held there (on `held`'s side): an add shows before → after. */
    heldQty?: number
    /** Money free to trade with there: the read-back says how much of it this uses. */
    freeUsd?: number | null
  },
): Pick<CardAction, 'label' | 'confirm' | 'tag' | 'target' | 'review'> {
  const side = order.side === 'long' ? 'Long' : 'Short'
  const kind = order.orderType ?? 'market'
  const lev = `${order.leverage}x`
  const margin = order.sizeUsd / order.leverage
  const marginText = `$${margin < 10 ? margin.toFixed(2) : Math.round(margin).toLocaleString('en-US')}`
  const entry = kind === 'limit' || kind === 'stop' ? (order.price ?? ctx.mark) : ctx.mark
  const qty = order.sizeUsd / entry
  const reduce = order.reduceOnly === true
  // Never a silent add (bug 2): an order on the side held adds to that position, the other side cuts it.
  const adds = !reduce && ctx.held === order.side
  const cuts = !reduce && ctx.held !== undefined && ctx.held !== order.side

  // What it uses, said against what's free ("$10 of $48 free"), when that fits on the line.
  const uses = (text: string) =>
    typeof ctx.freeUsd === 'number' &&
    lensSafe(text.replace(`${marginText} margin`, `${marginText} of ${formatUsd(ctx.freeUsd)} free`))
      .length <= LENS_LINE
      ? text.replace(`${marginText} margin`, `${marginText} of ${formatUsd(ctx.freeUsd)} free`)
      : text
  const first: string = reduce
    ? `${order.side === 'long' ? 'Buy back' : 'Sell'} ${formatQty(qty)} ${order.symbol}, reduce only`
    : kind === 'limit'
      ? `Limit ${side.toLowerCase()} ${order.symbol} ${lev} at ${formatUsdPrice(entry)}`
      : kind === 'stop'
        ? `Stop ${side.toLowerCase()} ${order.symbol} ${lev} at ${formatUsdPrice(entry)}`
        : kind === 'twap'
          ? `TWAP ${side.toLowerCase()} ${order.symbol} ${lev} over ${order.twapMinutes ?? 30} min`
          : adds
            ? uses(`Add to ${order.symbol} ${order.side} ${lev} ${GLYPH.dot} ${marginText} margin`)
            : cuts
              ? `${side} ${order.symbol} ${lev} ${GLYPH.dot} reduces your ${ctx.held}`
              : uses(`${side} ${order.symbol} ${lev} ${GLYPH.dot} ${marginText} margin`)

  // At market the spend is what's reviewed; the quantity follows the price when it's sent ("~").
  const sizeLine = `${kind === 'market' || kind === 'twap' ? '~' : ''}${formatQty(qty)} ${order.symbol} ${GLYPH.dot} $${Math.round(order.sizeUsd).toLocaleString('en-US')}${
    kind === 'market' || kind === 'twap' ? ` at ~${formatUsdPrice(ctx.mark)}` : ''
  }`
  // The prices whole always; their distance only as precisely as the line has room for.
  const protectLine = (pct: (price: number) => string | null) =>
    [
      order.stop !== null ? `stop ${formatUsdPrice(order.stop)}${pct(order.stop) ?? ''}` : null,
      order.takeProfit !== null
        ? `target ${formatUsdPrice(order.takeProfit)}${pct(order.takeProfit) ?? ''}`
        : null,
    ]
      .filter((t): t is string => t !== null)
      .join(` ${GLYPH.dot} `)
  const protect =
    [
      protectLine((p) => ` (${pctFrom(p, entry)})`),
      protectLine((p) => ` (${pctFrom(p, entry, 0)})`),
      protectLine(() => null),
    ].find((line) => lensSafe(line).length <= LENS_LINE) ?? protectLine(() => null)

  // Lens 3.0's before → after, only on an add: a fresh open's size is already the line above.
  const approx = kind === 'market' || kind === 'twap' ? '~' : ''
  const review =
    adds && ctx.heldQty
      ? {
          rows: [
            {
              label: 'Size',
              before: glanceQty(ctx.heldQty).slice(0, 12),
              after: `${approx}${glanceQty(ctx.heldQty + qty)} ${order.symbol}`.slice(0, 16),
            },
          ],
          ...(approx ? { price: `Near $${formatUsdPrice(ctx.mark)} ${GLYPH.dot} may move` } : {}),
        }
      : undefined

  return {
    ...(review ? { review } : {}),
    label: reduce
      ? `Reduce ${order.symbol}`
      : adds
        ? `Add to ${order.symbol} ${order.side}`
        : `${side} ${order.symbol} ${lev}`,
    tag: marginText,
    target: order.symbol,
    confirm: [
      { text: first, tone: 'bright' },
      { text: sizeLine, tone: 'normal' },
      ...(protect ? [{ text: protect, tone: 'normal' as const }] : []),
      where(ctx.venue, ctx.mode, reduce ? undefined : (order.marginMode ?? 'cross'), ctx.account),
    ],
  }
}

/** "Cancel limit buy 0.01 BTC at 58,000" and its read-back. */
export function cancelWords(
  order: VenueOrder,
  account?: string,
): Pick<CardAction, 'label' | 'confirm' | 'verb'> {
  const what =
    order.kind === 'twap'
      ? `TWAP ${order.side}`
      : order.kind === 'stop'
        ? 'stop'
        : order.kind === 'target'
          ? 'target'
          : `limit ${order.side}`
  const at = order.triggerPrice ?? order.price
  // What the order is worth at its own price: the dollars beside the amount (round 3).
  const worth = at && order.size > 0 ? ` · ~${formatUsd(order.size * at)}` : ''
  return {
    // The price tells two orders on one coin apart ("Cancel limit sell DOGE 0.0612").
    label: `Cancel ${what} ${order.symbol}${at ? ` ${formatUsdPrice(at)}` : ''}`.slice(0, 40),
    confirm: [
      { text: `Cancel ${what} ${order.symbol}${at ? ` at $${formatUsdPrice(at)}` : ''}`, tone: 'bright' },
      {
        text:
          order.kind === 'twap'
            ? `${formatQty(order.filled ?? 0)} done, ${formatQty(order.size)} ${order.symbol} left`
            : `${order.size > 0 ? `${formatQty(order.size)} ${order.symbol}${worth}` : 'whole position'}${order.reduceOnly ? ' · reduce only' : ''}`,
        tone: 'normal',
      },
      where(order.venue, order.mode, undefined, account),
    ],
  }
}

// ── The lens: open from a coin card, cancel from an account card ───────────

/**
 * Opening from a coin card: `open|<connection>|<coin>|<long|short>|<margin>`.
 * Leverage, stop and target come from the user's presets when it runs; only a
 * margin from the allowed choices decodes, so a tampered id opens nothing.
 */
export function encodeOpen(
  connectionId: string,
  symbol: string,
  side: 'long' | 'short',
  marginUsd: number,
): string {
  return `open|${connectionId}|${symbol}|${side}|${marginUsd}`
}

export function decodeOpen(
  id: string,
): { connectionId: string; symbol: string; side: 'long' | 'short'; marginUsd: number } | null {
  const parts = id.split('|')
  if (parts.length !== 5 || parts[0] !== 'open') return null
  const [, connectionId, symbol, side, raw] = parts as [string, string, string, string, string]
  const marginUsd = Number(raw)
  if (!connectionId || !/^[A-Za-z0-9]{1,16}$/.test(symbol)) return null
  if (side !== 'long' && side !== 'short') return null
  // A preset, or the most that fits ("Max"): any positive amount in whole cents. The send is
  // checked again against the order limit and the money free there.
  if (!(marginUsd > 0) || Math.round(marginUsd * 100) !== marginUsd * 100) return null
  return { connectionId, symbol, side, marginUsd }
}

/** The order a coin card's Long or Short opens: presets for leverage, stop and target. */
export function presetOpen(
  input: { symbol: string; side: 'long' | 'short'; marginUsd: number; mark: number },
  presets: Presets,
): OpenOrder {
  const { side, mark } = input
  const up = side === 'long' ? 1 : -1
  return {
    symbol: input.symbol,
    side,
    sizeUsd: input.marginUsd * presets.openLeverage,
    leverage: presets.openLeverage,
    marginMode: 'cross',
    orderType: 'market',
    // As the review prints them, so the prices shown are the prices sent.
    stop: reviewPrice(mark * (1 - (up * presets.stopDistancePct) / 100)),
    takeProfit: reviewPrice(mark * (1 + (up * presets.targetDistancePct) / 100)),
  }
}

/** A preset open's reviewed terms: the spend, leverage and the stop and target prices shown. */
export function openTerms(order: OpenOrder): string {
  return JSON.stringify({ usd: order.sizeUsd, lev: order.leverage, stop: order.stop, tp: order.takeProfit })
}

/**
 * The open to run for a tap with these terms: the same spend and leverage, the
 * reviewed stop and target kept while both are still on the right side of the
 * price now. Null when they aren't (or the tap carried no terms): review again.
 */
export function checkOpenTerms(order: OpenOrder, raw: string | undefined, mark: number): OpenOrder | null {
  if (!raw) return null
  let t: { usd?: number; lev?: number; stop?: number | null; tp?: number | null }
  try {
    t = JSON.parse(raw)
  } catch {
    return null
  }
  if (t.usd !== order.sizeUsd || t.lev !== order.leverage) return null
  // The protection reviewed is the protection sent: a stop or target the presets give can't go missing.
  if (!('stop' in t) || !('tp' in t)) return null
  if ((t.stop === null) !== (order.stop === null) || (t.tp === null) !== (order.takeProfit === null))
    return null
  const long = order.side === 'long'
  const stopOk = t.stop == null || (long ? t.stop < mark : t.stop > mark)
  const tpOk = t.tp == null || (long ? t.tp > mark : t.tp < mark)
  if (!stopOk || !tpOk) return null
  return { ...order, stop: t.stop ?? null, takeProfit: t.tp ?? null }
}

/** Cancelling from the account card: `cancel|<connection>|<order id>`. */
export function encodeCancel(connectionId: string, orderId: string): string {
  return `cancel|${connectionId}|${orderId}`
}

export function decodeCancel(id: string): { connectionId: string; orderId: string } | null {
  const parts = id.split('|')
  if (parts.length !== 3 || parts[0] !== 'cancel' || !parts[1] || !parts[2]) return null
  return { connectionId: parts[1], orderId: parts[2] }
}
