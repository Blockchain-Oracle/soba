import { VENUES } from '@soba/core'
import type { Exchange, Market } from 'ccxt'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import type { OpenOrder, OpenResult } from '../types'
import { friendlyFailure } from './actions'
import type { CexVenue } from './exchange'

type Params = Record<string, unknown>

/** Sōba trades USDT-margined perpetuals: "SOL" is "SOL/USDT:USDT" on every exchange. */
export const perpSymbol = (symbol: string) => `${symbol}/USDT:USDT`

/**
 * Open a position on an exchange with the user's trade-only key (copying a
 * call): cross leverage capped at the market's maximum, a market order sized
 * from the margin, and the call's stop and first target. Bybit and OKX take
 * them on the order itself (CCXT's `stopLoss` / `takeProfit`); Binance gets
 * reduce-only trigger orders right after the fill.
 */
export async function openCex(input: {
  venue: CexVenue
  exchange: Exchange
  hedgeMode: boolean
  order: OpenOrder
}): Promise<OpenResult> {
  const { venue, exchange, order } = input
  const name = VENUES[venue].name
  if (venue === 'coinbase') return { ok: false, headline: 'Coinbase is read-only in Sōba' }
  const symbol = perpSymbol(order.symbol)
  let market: Market
  try {
    market = exchange.market(symbol)
  } catch {
    return { ok: false, headline: `${order.symbol} isn’t on ${name}` }
  }

  try {
    const maxLeverage = market.limits?.leverage?.max ?? order.leverage
    const leverage = Math.max(1, Math.min(Math.floor(order.leverage), maxLeverage))
    try {
      await exchange.setLeverage(leverage, symbol, venue === 'okx' ? { marginMode: 'cross' } : {})
    } catch (error) {
      // Bybit refuses to "change" leverage to the value it already has.
      if (!/not modified|110043/i.test(String(error))) throw error
    }
    const ticker = await exchange.fetchTicker(symbol)
    const price = ticker.last ?? ticker.close
    if (!price) return { ok: false, headline: `No price for ${order.symbol} right now` }
    const contractSize = market.contractSize ?? 1
    let amount = 0
    try {
      amount = Number(exchange.amountToPrecision(symbol, (order.marginUsd * leverage) / price / contractSize))
    } catch {
      amount = 0
    }
    if (!amount)
      return { ok: false, headline: 'Too small to open', detail: `Raise the copy size for ${order.symbol}` }

    const side = order.side === 'long' ? 'buy' : 'sell'
    const params: Params = venue === 'okx' ? { marginMode: 'cross' } : {}
    if (input.hedgeMode) {
      if (venue === 'binance') params.positionSide = order.side === 'long' ? 'LONG' : 'SHORT'
      if (venue === 'bybit') params.positionIdx = order.side === 'long' ? 1 : 2
      if (venue === 'okx') params.posSide = order.side
    }
    const level = (p: number) => Number(exchange.priceToPrecision(symbol, p))
    if (venue !== 'binance') {
      if (order.stop !== null) params.stopLoss = { triggerPrice: level(order.stop) }
      if (order.takeProfit !== null) params.takeProfit = { triggerPrice: level(order.takeProfit) }
    }
    const placed = await exchange.createOrder(symbol, 'market', side, amount, undefined, params)

    let protectNote = ''
    if (venue === 'binance' && (order.stop !== null || order.takeProfit !== null)) {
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

    const fillPrice = placed.average ?? placed.price ?? price
    const size = amount * contractSize
    return {
      ok: true,
      headline: `Opened ${formatQty(size)} ${order.symbol} ${order.side}`,
      detail: `at ${placed.average ? '' : '~'}${formatUsdPrice(fillPrice)} · ${leverage}x${protectNote}`,
      venueRef: placed.id,
      fillPrice,
      size,
      leverage,
    }
  } catch (error) {
    return friendlyFailure(error, name)
  }
}
