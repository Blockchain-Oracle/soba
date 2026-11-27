import ccxt, { type Exchange } from 'ccxt'
import type { ConnectionRow } from '../connections/repo'
import { isCexVenue, parseCredentials, userClient } from '../venues/cex/exchange'
import { topUpPractice } from '../venues/cex/fund'

/**
 * A returned Try login made ready for the next visitor (`37-` §5): every
 * order cancelled, every position closed at market, and practice money topped
 * up where the app allows it (Bybit Demo; Binance tops up only by hand).
 * Practice money only: these are Demo and Testnet accounts.
 */
export async function flattenLogin(
  login: ConnectionRow,
  secret: string,
): Promise<{ closed: number; cancelled: number }> {
  const exchange = await clientFor(login, secret)
  if (!exchange) return { closed: 0, cancelled: 0 }
  let cancelled = 0
  let closed = 0
  ;(exchange.options as Record<string, unknown>).warnOnFetchOpenOrdersWithoutSymbol = false
  const orders = await exchange.fetchOpenOrders().catch(() => [])
  const triggers =
    login.venue === 'bybit' || login.venue === 'okx'
      ? await exchange
          .fetchOpenOrders(
            undefined,
            undefined,
            undefined,
            login.venue === 'okx' ? { ordType: 'conditional' } : { trigger: true },
          )
          .catch(() => [])
      : []
  for (const order of [...orders, ...triggers]) {
    if (!order.id || !order.symbol) continue
    const params = triggers.includes(order) ? { trigger: true } : {}
    if (
      await exchange.cancelOrder(order.id, order.symbol, params).then(
        () => true,
        () => false,
      )
    )
      cancelled++
  }
  const positions = await exchange.fetchPositions().catch(() => [])
  for (const p of positions) {
    const amount = Math.abs(Number(p.contracts ?? 0))
    if (!p.symbol || !(amount > 0)) continue
    const side = p.side === 'short' ? 'buy' : 'sell'
    const params: Record<string, unknown> = { reduceOnly: true }
    const hedged = Boolean(
      (p.info as Record<string, unknown> | undefined)?.positionSide &&
        (p.info as Record<string, unknown>).positionSide !== 'BOTH',
    )
    if (login.venue === 'binance' && hedged) {
      delete params.reduceOnly
      params.positionSide = p.side === 'short' ? 'SHORT' : 'LONG'
    }
    // Hyperliquid's market orders are limits with slippage: they need today's price.
    const price =
      login.venue === 'hyperliquid' ? Number(p.markPrice ?? p.entryPrice ?? 0) || undefined : undefined
    if (
      await exchange.createOrder(p.symbol, 'market', side, amount, price, params).then(
        () => true,
        () => false,
      )
    )
      closed++
  }
  if (login.venue === 'bybit') await topUpPractice(exchange, 'bybit').catch(() => null)
  return { closed, cancelled }
}

async function clientFor(login: ConnectionRow, secret: string): Promise<Exchange | null> {
  if (login.venue === 'hyperliquid') {
    const hl = new ccxt.hyperliquid({ walletAddress: login.accountRef, privateKey: secret })
    hl.setSandboxMode(true)
    await hl.loadMarkets()
    return hl
  }
  if (!isCexVenue(login.venue) || login.venue === 'coinbase') return null
  return userClient(login.venue, 'test', parseCredentials(secret))
}
