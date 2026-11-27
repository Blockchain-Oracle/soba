import { VENUES } from '@soba/core'
import {
  AuthenticationError,
  type Exchange,
  ExchangeError,
  InsufficientFunds,
  InvalidOrder,
  NetworkError,
  PermissionDenied,
} from 'ccxt'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import { noAnswer } from '../../money/transport'
import { venueClientId } from '../client-id'
import type { ActionResult, Position, VenueAction } from '../types'
import type { CexVenue } from './exchange'
import type { NativePosition, StopInfo } from './normalize'

type Params = Record<string, unknown>

/**
 * Exchange actions for one position. Every order is reduce-only (it can only
 * shrink or protect what's already open), sized from presets, and sent with the
 * user's trade-only key. Hedge-mode accounts name the side explicitly instead.
 */
export async function executeCex(input: {
  venue: CexVenue
  exchange: Exchange
  action: VenueAction
  native: NativePosition
  position: Position
  stops: StopInfo[]
  /** Sōba's id for a close, so it can be found after no answer. */
  clientRef?: string
}): Promise<ActionResult> {
  const { venue, exchange, action, native, position } = input
  const clientOrderId = input.clientRef ? venueClientId(venue, input.clientRef) : undefined
  const symbol = native.ccxtSymbol
  const closingSide = native.side === 'long' ? 'sell' : 'buy'
  if (venue === 'coinbase') return { ok: false, headline: 'Coinbase trades spot only in Sōba' }

  try {
    switch (action.kind) {
      case 'close': {
        // The reviewed size (in coins) when there is one, as contracts.
        const raw =
          action.percent >= 100
            ? native.contracts
            : action.size !== undefined
              ? action.size / native.contractSize
              : (native.contracts * action.percent) / 100
        let amount: number
        try {
          amount = Number(exchange.amountToPrecision(symbol, raw))
        } catch {
          amount = 0
        }
        if (!amount) return { ok: false, headline: 'Too small to split', detail: 'Close all instead' }
        const order = await exchange.createOrder(symbol, 'market', closingSide, amount, undefined, {
          ...sideParams(venue, native, true),
          ...(clientOrderId ? { clientOrderId } : {}),
        })
        const base = amount * native.contractSize
        const price = order.average ?? order.price
        return {
          ok: true,
          headline: `Closed ${formatQty(base)} ${position.symbol}`,
          detail: price ? `at ${formatUsdPrice(price)}` : `at market, ~${formatUsdPrice(position.markPrice)}`,
          venueRef: order.id,
        }
      }

      case 'margin': {
        if (native.marginMode !== 'isolated') {
          return { ok: false, headline: 'Margin moves only on isolated positions' }
        }
        const params = sideParams(venue, native, false)
        const amount = Math.abs(action.deltaUsd)
        if (action.deltaUsd > 0) await exchange.addMargin(symbol, amount, params)
        else await exchange.reduceMargin(symbol, amount, params)
        return {
          ok: true,
          headline: `${action.deltaUsd > 0 ? 'Added' : 'Removed'} $${amount} margin`,
          detail: `${position.symbol} ${position.side}`,
        }
      }

      case 'stop': {
        const away = action.distancePct / 100
        const raw =
          action.price ??
          (native.side === 'long' ? position.markPrice * (1 - away) : position.markPrice * (1 + away))
        const trigger = Number(exchange.priceToPrecision(symbol, raw))
        await setLeg(exchange, venue, native, input.stops, 'stop', trigger)
        return {
          ok: true,
          headline: `Stop set at ${formatUsdPrice(trigger)}`,
          detail: `${position.symbol} ${position.side} · closes all`,
        }
      }

      case 'clearStop': {
        // Only stops: a target on the same position stays.
        if ((await clearLegs(exchange, venue, native, input.stops, 'stop')) === 0)
          return { ok: true, headline: 'No stop to clear', detail: position.symbol }
        return { ok: true, headline: 'Stop cleared', detail: `${position.symbol} ${position.side}` }
      }

      case 'target': {
        const away = action.distancePct / 100
        const raw =
          action.price ??
          (native.side === 'long' ? position.markPrice * (1 + away) : position.markPrice * (1 - away))
        const trigger = Number(exchange.priceToPrecision(symbol, raw))
        await setLeg(exchange, venue, native, input.stops, 'target', trigger)
        return {
          ok: true,
          headline: `Target set at ${formatUsdPrice(trigger)}`,
          detail: `${position.symbol} ${position.side} · closes all`,
        }
      }

      case 'clearTarget': {
        if ((await clearLegs(exchange, venue, native, input.stops, 'target')) === 0)
          return { ok: true, headline: 'No target to clear', detail: position.symbol }
        return { ok: true, headline: 'Target cleared', detail: `${position.symbol} ${position.side}` }
      }

      case 'leverage': {
        try {
          await exchange.setLeverage(
            action.leverage,
            symbol,
            venue === 'okx' ? { marginMode: native.marginMode } : {},
          )
        } catch (error) {
          // Bybit refuses to "change" leverage to the value it already has.
          if (!/not modified|110043/i.test(String(error))) throw error
        }
        return {
          ok: true,
          headline: `Leverage ${Math.round(position.leverage)}x to ${action.leverage}x`,
          detail: `${position.symbol} ${position.side} · ${native.marginMode}`,
        }
      }
    }
  } catch (error) {
    return friendlyFailure(error, VENUES[venue].name)
  }
}

/**
 * How each exchange names the side in hedge mode. In one-way mode a plain
 * reduce-only flag is enough. Binance rejects reduceOnly in hedge mode, and OKX
 * orders must use the position's own margin mode.
 */
function sideParams(venue: CexVenue, n: NativePosition, reduce: boolean): Params {
  const params: Params = {}
  if (venue === 'okx') params.marginMode = n.marginMode
  if (!n.hedged) {
    if (reduce) params.reduceOnly = true
    return params
  }
  switch (venue) {
    case 'binance':
      params.positionSide = n.side === 'long' ? 'LONG' : 'SHORT'
      break
    case 'bybit':
      params.positionIdx = n.side === 'long' ? 1 : 2
      if (reduce) params.reduceOnly = true
      break
    case 'okx':
      params.posSide = n.side
      break
  }
  return params
}

type Leg = StopInfo['kind']

/**
 * A position has one stop and one target. A new one is placed before the old
 * one goes, so the position is never left unprotected in between. Bybit keeps
 * both on the position itself ("trading stop"), where a new value replaces the old.
 */
async function setLeg(
  exchange: Exchange,
  venue: CexVenue,
  native: NativePosition,
  stops: StopInfo[],
  kind: Leg,
  trigger: number,
): Promise<void> {
  if (venue === 'bybit') {
    await bybitTradingStop(
      exchange,
      native,
      kind === 'stop' ? { stopLoss: String(trigger) } : { takeProfit: String(trigger) },
    )
    return
  }
  await placeLeg(exchange, venue, native, kind, trigger)
  await clearLegs(exchange, venue, native, stops, kind)
}

/** A stop or target order that closes the whole position at the mark price. */
async function placeLeg(
  exchange: Exchange,
  venue: CexVenue,
  native: NativePosition,
  kind: Leg,
  trigger: number,
): Promise<void> {
  const markPrice =
    venue === 'binance'
      ? { workingType: 'MARK_PRICE' }
      : kind === 'stop'
        ? { slTriggerPxType: 'mark' }
        : { tpTriggerPxType: 'mark' }
  await exchange.createOrder(
    native.ccxtSymbol,
    'market',
    native.side === 'long' ? 'sell' : 'buy',
    native.contracts,
    undefined,
    {
      ...sideParams(venue, native, true),
      ...(kind === 'stop' ? { stopLossPrice: trigger } : { takeProfitPrice: trigger }),
      ...markPrice,
    },
  )
}

/**
 * Removes every stop (or every target) on this position and says how many
 * there were. An order that held both (OKX's OCO) takes the other leg with it,
 * so that leg is put back on its own.
 */
async function clearLegs(
  exchange: Exchange,
  venue: CexVenue,
  native: NativePosition,
  stops: StopInfo[],
  kind: Leg,
): Promise<number> {
  const mine = stops.filter(
    (s) => s.kind === kind && s.ccxtSymbol === native.ccxtSymbol && s.protects === native.side,
  )
  for (const leg of mine) {
    if (leg.orderId === null) {
      await bybitTradingStop(exchange, native, kind === 'stop' ? { stopLoss: '0' } : { takeProfit: '0' })
      continue
    }
    await exchange.cancelOrder(leg.orderId, native.ccxtSymbol, { trigger: true })
    const other = stops.find((s) => s.orderId === leg.orderId && s.kind !== kind)
    if (other) await placeLeg(exchange, venue, native, other.kind, other.triggerPrice)
  }
  return mine.length
}

/** Bybit's stop and target on the position itself ("trading stop"); "0" removes one. */
async function bybitTradingStop(
  exchange: Exchange,
  n: NativePosition,
  set: { stopLoss?: string; takeProfit?: string },
): Promise<void> {
  const market = exchange.market(n.ccxtSymbol)
  // CCXT exposes Bybit's raw endpoints as implicit methods.
  const raw = exchange as unknown as { privatePostV5PositionTradingStop: (p: Params) => Promise<unknown> }
  await raw.privatePostV5PositionTradingStop({
    category: 'linear',
    symbol: market.id,
    ...(set.stopLoss !== undefined ? { stopLoss: set.stopLoss, slTriggerBy: 'MarkPrice' } : {}),
    ...(set.takeProfit !== undefined ? { takeProfit: set.takeProfit, tpTriggerBy: 'MarkPrice' } : {}),
    tpslMode: 'Full',
    positionIdx: n.hedged ? (n.side === 'long' ? 1 : 2) : 0,
  })
}

/** One short line for the lens, plus a hint. Never pretend an unknown outcome failed. */
export function friendlyFailure(error: unknown, venueName: string): ActionResult {
  const message = venueMessage(error)
  // OKX: live API orders need identity verification level 2 (error 59113).
  if (/59113|KYC/i.test(String((error as Error)?.message ?? ''))) {
    return {
      ok: false,
      headline: `${venueName} needs ID verification`,
      detail: 'KYC level 2 is required for API orders',
    }
  }
  if (error instanceof InsufficientFunds) return { ok: false, headline: 'Not enough margin', detail: message }
  if (error instanceof AuthenticationError || error instanceof PermissionDenied) {
    return { ok: false, headline: "The key can't do this", detail: 'Check its permissions on the website' }
  }
  if (error instanceof InvalidOrder)
    return { ok: false, headline: `${venueName} refused it`, detail: message }
  // No answer is not a no: the money flow checks the account before it says anything.
  if (error instanceof NetworkError && noAnswer(error)) {
    return { ok: false, unknown: true, headline: `No answer from ${venueName}` }
  }
  if (error instanceof ExchangeError) return { ok: false, headline: `${venueName} error`, detail: message }
  return { ok: false, headline: 'Something went wrong', detail: message }
}

/** Pull the exchange's own message out of CCXT's "venue {json}" error text. */
function venueMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  const match = text.match(/"(?:retMsg|msg|sMsg|message|error_details)"\s*:\s*"([^"]+)"/)
  return (match?.[1] ?? text.replace(/^\w+\s*/, '')).slice(0, 60)
}
