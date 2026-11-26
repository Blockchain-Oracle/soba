import { type Holding, type Mode, SPOT_CHART, type SpotChartRange, type SpotPoint, VENUES } from '@soba/core'
import { type Exchange, InsufficientFunds, type Order } from 'ccxt'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import type { ActionResult, SwapOrder, SwapResult, TransferOrder } from '../types'
import { friendlyFailure } from './actions'
import type { CexVenue } from './exchange'

/**
 * Spot on Binance, Bybit and OKX with the user's trade-only key: holdings,
 * market buys and sells against USDT, and (Binance only) moving USDT between
 * the account's own spot and USDⓈ-M futures wallets. Coinbase buys and sells
 * through the same helpers against USD or USDC (`quote`).
 *
 * - Bybit's Unified account and OKX's trading account keep one balance for spot
 *   and futures, so there is nothing to move there.
 * - Binance Demo has no wallet API (`sapi`), so its moves are Mainnet only.
 * - A buy spends an exact number of dollars (CCXT's "market buy with cost");
 *   a sell sells the coin amount those dollars buy at the last price.
 */

export const CEX_QUOTE = 'USDT'
const STABLES = new Set(['USDT', 'USDC', 'FDUSD', 'USD'])
const MIN_HOLDING_USD = 1

export const spotSymbol = (coin: string, quote: string = CEX_QUOTE) => `${coin}/${quote}`

/** Can this login move money between spot and futures through Sōba? */
export function canTransfer(venue: CexVenue, mode: Mode, keyMayTransfer: boolean): boolean {
  return venue === 'binance' && mode === 'live' && keyMayTransfer
}

/** The coins this exchange sells for the quote coin on spot (from the loaded market list). */
export function spotCoinsOf(exchange: Exchange, quote: string = CEX_QUOTE): string[] {
  const out = new Set<string>()
  for (const market of Object.values(exchange.markets ?? {})) {
    if (market?.spot && market.quote === quote && market.active !== false) out.add(market.base)
  }
  return [...out]
}

/**
 * Coins held on spot, largest first, valued at the last USDT price. On Bybit
 * and OKX this is the shared trading balance; on Binance it's the spot wallet.
 */
export async function fetchSpotHoldings(exchange: Exchange, venue: CexVenue): Promise<Holding[]> {
  const balance = await exchange.fetchBalance(venue === 'binance' ? { type: 'spot' } : {})
  const totals = (balance.total ?? {}) as unknown as Record<string, number | undefined>
  const held = Object.entries(totals)
    .map(([asset, amount]) => [asset, Number(amount ?? 0)] as const)
    .filter(([, amount]) => amount > 0)
  const priced = held
    .map(([asset]) => asset)
    .filter((asset) => !STABLES.has(asset) && exchange.markets?.[spotSymbol(asset)])
  const tickers = priced.length ? await exchange.fetchTickers(priced.map((asset) => spotSymbol(asset))) : {}
  return held
    .map(([asset, amount]) => {
      const price = STABLES.has(asset) ? 1 : (tickers[spotSymbol(asset)]?.last ?? null)
      return { asset, amount, valueUsd: price === null ? 0 : amount * price }
    })
    .filter((h) => h.valueUsd >= MIN_HOLDING_USD)
    .sort((a, b) => b.valueUsd - a.valueUsd)
}

/** The last spot price of a coin in the quote coin, or null when the exchange doesn't list it. */
export async function spotPrice(
  exchange: Exchange,
  coin: string,
  quote: string = CEX_QUOTE,
): Promise<number | null> {
  if (STABLES.has(coin)) return 1
  if (!exchange.markets?.[spotSymbol(coin, quote)]) return null
  const ticker = await exchange.fetchTicker(spotSymbol(coin, quote))
  const price = ticker.last ?? ticker.close
  return price && price > 0 ? price : null
}

/** A spot coin's closes in the quote coin over a range, from this exchange's own spot book (oldest first). */
export async function spotHistoryCex(
  exchange: Exchange,
  coin: string,
  range: SpotChartRange,
  quote: string = CEX_QUOTE,
): Promise<SpotPoint[]> {
  if (STABLES.has(coin) || !exchange.markets?.[spotSymbol(coin, quote)]) return []
  const { interval, count, ms } = SPOT_CHART[range]
  const rows = await exchange.fetchOHLCV(spotSymbol(coin, quote), interval, Date.now() - count * ms, count)
  return rows.map(([t, , , , close]) => ({ t: Number(t), price: Number(close) })).filter((p) => p.price > 0)
}

/** Read a market order back once when the exchange answered before reporting the fill. */
async function settled(exchange: Exchange, venue: CexVenue, placed: Order, symbol: string): Promise<Order> {
  if ((placed.filled && placed.average) || !placed.id) return placed
  try {
    // Bybit's Unified account only finds recent orders this way, which is all we need.
    return await exchange.fetchOrder(placed.id, symbol, venue === 'bybit' ? { acknowledged: true } : {})
  } catch {
    return placed
  }
}

export async function swapCex(input: {
  venue: CexVenue
  exchange: Exchange
  order: SwapOrder
  /** The coin spot pairs trade against here (USDT; USD or USDC on Coinbase). */
  quote?: string
}): Promise<SwapResult> {
  const { venue, exchange, order } = input
  const quote = input.quote ?? CEX_QUOTE
  const name = VENUES[venue].name
  const buying = order.sell === quote
  if (!buying && order.buy !== quote)
    return {
      ok: false,
      headline: `Swap through ${quote}`,
      detail: `${order.sell} to ${quote}, then ${quote} to ${order.buy}`,
    }
  const coin = buying ? order.buy : order.sell
  const symbol = spotSymbol(coin, quote)
  if (!exchange.markets?.[symbol]) return { ok: false, headline: `${coin} isn’t on ${name} spot` }
  try {
    const price = await spotPrice(exchange, coin, quote)
    if (price === null) return { ok: false, headline: `No price for ${coin} right now` }
    let placed: Order
    if (buying) {
      const cost = Number(exchange.costToPrecision(symbol, order.amountUsd))
      placed = await exchange.createMarketBuyOrderWithCost(symbol, cost)
    } else {
      let amount = 0
      try {
        amount = Number(exchange.amountToPrecision(symbol, order.amountUsd / price))
      } catch {
        amount = 0
      }
      if (!amount)
        return { ok: false, headline: 'That amount is too small', detail: `For ${coin} on ${name}` }
      placed = await exchange.createOrder(symbol, 'market', 'sell', amount)
    }
    const done = await settled(exchange, venue, placed, symbol)
    const size = done.filled || order.amountUsd / price
    const fill = done.average ?? price
    return {
      ok: true,
      headline: `${buying ? 'Bought' : 'Sold'} ${formatQty(size)} ${coin}`,
      detail: `at ${done.average ? '' : '~'}$${formatUsdPrice(fill)} · $${(size * fill).toFixed(2)}`,
      venueRef: placed.id,
      size,
      fillPrice: fill,
    }
  } catch (error) {
    if (error instanceof InsufficientFunds)
      return { ok: false, headline: `Not enough ${order.sell} on spot`, detail: 'Nothing was swapped' }
    return friendlyFailure(error, name)
  }
}

/** Binance: USDT between this account's own spot and USDⓈ-M futures wallets (CCXT `transfer`). */
export async function transferCex(input: {
  venue: CexVenue
  mode: Mode
  exchange: Exchange
  order: TransferOrder
}): Promise<ActionResult> {
  const { venue, mode, exchange, order } = input
  const name = VENUES[venue].name
  if (venue !== 'binance')
    return { ok: false, headline: `${name} keeps one balance`, detail: 'Spot and futures share it' }
  if (mode !== 'live')
    return { ok: false, headline: 'Binance Demo can’t move money by API', detail: 'Mainnet only' }
  const from = order.to === 'spot' ? 'linear' : 'spot'
  const to = order.to === 'spot' ? 'spot' : 'linear'
  try {
    await exchange.transfer(CEX_QUOTE, order.amountUsd, from, to)
    return {
      ok: true,
      headline: `Moved $${order.amountUsd.toFixed(2)} to ${order.to === 'spot' ? 'spot' : 'futures'}`,
      detail: 'On your account',
    }
  } catch (error) {
    if (error instanceof InsufficientFunds)
      return { ok: false, headline: `Not enough USDT in ${order.to === 'spot' ? 'futures' : 'spot'}` }
    return friendlyFailure(error, name)
  }
}

/** Where to send coins to fund this account: the exchange's own deposit address (Mainnet only). */
export async function depositAddressCex(input: {
  exchange: Exchange
  venue: CexVenue
  coin: string
  network?: string
}): Promise<{ address: string; tag?: string; network?: string } | { error: string }> {
  const name = VENUES[input.venue].name
  try {
    const found = await input.exchange.fetchDepositAddress(
      input.coin,
      input.network ? { network: input.network } : {},
    )
    if (!found.address) return { error: `${name} gave no address` }
    return { address: found.address, tag: found.tag ?? undefined, network: found.network ?? input.network }
  } catch (error) {
    return { error: friendlyFailure(error, name).headline }
  }
}
