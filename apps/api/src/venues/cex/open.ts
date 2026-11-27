import { entryRules, VENUES } from '@soba/core'
import type { Exchange, Market } from 'ccxt'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import { venueClientId } from '../client-id'
import type { OpenOrder, OpenResult } from '../types'
import { friendlyFailure } from './actions'
import type { CexVenue } from './exchange'

type Params = Record<string, unknown>

/** Sōba trades USDT-margined perpetuals: "SOL" is "SOL/USDT:USDT" on every exchange. */
export const perpSymbol = (symbol: string) => `${symbol}/USDT:USDT`

/**
 * Which way a stop entry's price is crossed, for Bybit's `triggerDirection`:
 * above the exchange's last price it waits for a rise, below it for a fall.
 */
export const triggerDirection = (trigger: number, last: number) =>
  trigger > last ? 'ascending' : 'descending'

/**
 * Open (or reduce) a position on an exchange with the user's trade-only key,
 * from the website's ticket, a spoken order or a copied call:
 * - market: fills now; limit: rests on the book (good till cancelled); stop:
 *   a market order the exchange sends when its price is crossed.
 * - Leverage is capped at the market's maximum. Margin is cross, or isolated
 *   where the exchange sets it per order or coin (`ENTRY_RULES`).
 * - Bybit and OKX take the take-profit and stop on the order itself (CCXT's
 *   `stopLoss` / `takeProfit`); Binance gets reduce-only trigger orders right
 *   after a market fill, and its resting entries carry none.
 * - Hedge-mode accounts name the position's side; a reduce-only order names
 *   the side it shrinks.
 */
export async function openCex(input: {
  venue: CexVenue
  exchange: Exchange
  hedgeMode: boolean
  order: OpenOrder
}): Promise<OpenResult> {
  const { venue, exchange, order } = input
  const name = VENUES[venue].name
  if (venue === 'coinbase') return { ok: false, headline: 'Coinbase trades spot only in Sōba' }
  const symbol = perpSymbol(order.symbol)
  let market: Market
  try {
    market = exchange.market(symbol)
  } catch {
    return { ok: false, headline: `${order.symbol} isn’t on ${name}` }
  }
  const kind = order.orderType ?? 'market'
  const rules = entryRules(venue)
  if (!rules.types.includes(kind)) return { ok: false, headline: `${name} takes market, limit and stop` }
  const reduceOnly = order.reduceOnly === true
  const marginMode = !reduceOnly && order.marginMode === 'isolated' && rules.isolated ? 'isolated' : 'cross'
  // The position this order opens, adds to or (reduce-only) shrinks.
  const positionSide = reduceOnly ? (order.side === 'long' ? 'short' : 'long') : order.side

  try {
    const maxLeverage = market.limits?.leverage?.max ?? order.leverage
    const leverage = Math.max(1, Math.min(Math.floor(order.leverage), maxLeverage))
    if (!reduceOnly) {
      if (venue === 'binance') {
        try {
          await exchange.setMarginMode(marginMode, symbol)
        } catch (error) {
          // Binance refuses to "change" the margin type to the one it already has (-4046).
          if (!/-4046|No need to change margin type/i.test(String(error))) throw error
        }
      }
      try {
        await exchange.setLeverage(
          leverage,
          symbol,
          venue === 'okx'
            ? {
                marginMode,
                ...(input.hedgeMode && marginMode === 'isolated' ? { posSide: positionSide } : {}),
              }
            : {},
        )
      } catch (error) {
        // Bybit refuses to "change" leverage to the value it already has.
        if (!/not modified|110043/i.test(String(error))) throw error
      }
    }
    const ticker = await exchange.fetchTicker(symbol)
    const last = ticker.last ?? ticker.close
    if (!last) return { ok: false, headline: `No price for ${order.symbol} right now` }
    const level = (p: number) => Number(exchange.priceToPrecision(symbol, p))
    const entry = kind === 'market' ? last : (order.price ?? last)
    const contractSize = market.contractSize ?? 1
    let amount = 0
    try {
      // The dollars asked for, at the leverage actually used (a capped leverage makes the position smaller).
      const sizeUsd = reduceOnly ? order.sizeUsd : (order.sizeUsd / order.leverage) * leverage
      amount = Number(exchange.amountToPrecision(symbol, sizeUsd / entry / contractSize))
    } catch {
      amount = 0
    }
    if (!amount)
      return { ok: false, headline: 'Too small to place', detail: `Raise the size for ${order.symbol}` }

    const side = order.side === 'long' ? 'buy' : 'sell'
    const params: Params = {
      ...(venue === 'okx' ? { marginMode } : {}),
      ...(order.clientRef ? { clientOrderId: venueClientId(venue, order.clientRef) } : {}),
    }
    if (input.hedgeMode) {
      if (venue === 'binance') params.positionSide = positionSide === 'long' ? 'LONG' : 'SHORT'
      if (venue === 'bybit') {
        params.positionIdx = positionSide === 'long' ? 1 : 2
        if (reduceOnly) params.reduceOnly = true
      }
      if (venue === 'okx') params.posSide = positionSide
    } else if (reduceOnly) params.reduceOnly = true
    const attaches = venue !== 'binance' && !reduceOnly
    if (attaches) {
      if (order.stop !== null) params.stopLoss = { triggerPrice: level(order.stop) }
      if (order.takeProfit !== null) params.takeProfit = { triggerPrice: level(order.takeProfit) }
    }

    const placed =
      kind === 'limit'
        ? await exchange.createOrder(symbol, 'limit', side, amount, level(entry), params)
        : kind === 'stop'
          ? await exchange.createOrder(symbol, 'market', side, amount, undefined, {
              ...params,
              triggerPrice: level(entry),
              ...(venue === 'bybit' ? { triggerDirection: triggerDirection(entry, last) } : {}),
            })
          : await exchange.createOrder(symbol, 'market', side, amount, undefined, params)

    const size = amount * contractSize
    const how = `${leverage}x ${marginMode}`
    if (kind !== 'market') {
      return {
        ok: true,
        resting: true,
        headline: `${kind === 'stop' ? 'Stop' : 'Limit'} ${side} ${formatQty(size)} ${order.symbol} at ${formatUsdPrice(level(entry))}`,
        detail: reduceOnly ? 'reduce only · waiting' : `${how} · waiting`,
        venueRef: placed.id,
        size,
        leverage,
      }
    }

    let protectNote = ''
    if (venue === 'binance' && !reduceOnly && (order.stop !== null || order.takeProfit !== null)) {
      const closing = side === 'buy' ? 'sell' : 'buy'
      const base: Params = input.hedgeMode ? { positionSide: params.positionSide } : { reduceOnly: true }
      try {
        if (order.stop !== null) {
          await exchange.createOrder(symbol, 'market', closing, amount, undefined, {
            ...base,
            stopLossPrice: level(order.stop),
            workingType: 'MARK_PRICE',
          })
        }
        if (order.takeProfit !== null) {
          await exchange.createOrder(symbol, 'market', closing, amount, undefined, {
            ...base,
            takeProfitPrice: level(order.takeProfit),
            workingType: 'MARK_PRICE',
          })
        }
      } catch (error) {
        protectNote = ' · stop not set, add it on the card'
        console.warn(`[${venue}] protect after open failed: ${String(error).slice(0, 120)}`)
      }
    }

    const fillPrice = placed.average ?? placed.price ?? last
    return {
      ok: true,
      headline: reduceOnly
        ? `${side === 'buy' ? 'Bought' : 'Sold'} ${formatQty(size)} ${order.symbol}`
        : `Opened ${formatQty(size)} ${order.symbol} ${order.side}`,
      detail: `at ${placed.average ? '' : '~'}${formatUsdPrice(fillPrice)} · ${reduceOnly ? 'reduce only' : how}${protectNote}`,
      venueRef: placed.id,
      fillPrice,
      size,
      leverage,
    }
  } catch (error) {
    // Binance keeps one margin mode per coin while a position or order is open there.
    if (/-4047|-4048/.test(String((error as Error)?.message ?? error)))
      return {
        ok: false,
        headline: `${order.symbol} is ${marginMode === 'cross' ? 'isolated' : 'cross'} on ${name}`,
        detail: `Pick ${marginMode === 'cross' ? 'isolated' : 'cross'}, or close it first`,
      }
    return friendlyFailure(error, name)
  }
}
