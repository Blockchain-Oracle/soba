import {
  buildHmacSignature,
  createSecureClient,
  type InsufficientLiquidityError,
  OrderSide,
  OrderType,
  type SessionSignerKnownScope,
} from '@polymarket/client'
import { privateKey } from '@polymarket/client/viem'
import { BETS, type Mode } from '@soba/core'
import { formatCents } from '@soba/glass-format'
import { privateKeyToAccount } from 'viem/accounts'
import { exactCents, formatQty, formatShares, formatUsd } from '../../cards/numbers'
import { env } from '../../env'
import { betMarketRefs } from '../../market/bets'
import type { ActionResult, BetOrder, PredictionAction, PredictionPosition, VenueOrder } from '../types'
import { tradingAvailability } from './region'

/**
 * Trading Polymarket from the glasses with a session key: a trade-only signer
 * the account owner authorised from their wallet. It can place and cancel its
 * own orders; it can never withdraw. Orders are attributed to Sōba's builder code.
 */

type SecureClient = Awaited<ReturnType<typeof createSecureClient>>

/** The only Relayer calls Sōba's builder key signs: session keys and the gasless wallet setup. */
const BUILDER_SIGNABLE = new Set([
  'POST /v1/session-signers/authorizations',
  'POST /v1/session-signers/revocations',
  'POST /submit',
])

export function isBuilderSignable(method: string, path: string): boolean {
  return BUILDER_SIGNABLE.has(`${method.toUpperCase()} ${path}`)
}

/** The headers Polymarket's Relayer expects from a builder, as the SDK's own builder signer makes them. */
export async function builderHeaders(
  creds: { key: string; secret: string; passphrase: string },
  method: string,
  path: string,
  body: string | undefined,
  now = Date.now(),
): Promise<Record<string, string>> {
  const timestamp = Math.floor(now / 1000)
  return {
    POLY_BUILDER_API_KEY: creds.key,
    POLY_BUILDER_PASSPHRASE: creds.passphrase,
    POLY_BUILDER_SIGNATURE: await buildHmacSignature(
      creds.secret,
      timestamp,
      method.toUpperCase(),
      path,
      body,
    ),
    POLY_BUILDER_TIMESTAMP: `${timestamp}`,
  }
}

/** One client per connection: creating one signs in to the order book (an API-key handshake). */
const clients = new Map<string, Promise<SecureClient>>()

/** Sōba's Builder credentials (server only), or null when this server isn't set up for trading. */
export function builderCredentials(): { key: string; secret: string; passphrase: string } | null {
  if (
    !env.POLYMARKET_BUILDER_API_KEY ||
    !env.POLYMARKET_BUILDER_SECRET ||
    !env.POLYMARKET_BUILDER_PASSPHRASE
  ) {
    return null
  }
  return {
    key: env.POLYMARKET_BUILDER_API_KEY,
    secret: env.POLYMARKET_BUILDER_SECRET,
    passphrase: env.POLYMARKET_BUILDER_PASSPHRASE,
  }
}

function sessionClient(connectionId: string, account: string, sessionKey: string): Promise<SecureClient> {
  let client = clients.get(connectionId)
  if (!client) {
    client = createSecureClient({ signer: privateKey(sessionKey), wallet: account })
    // A failed sign-in must not stick: the next attempt tries again.
    client.catch(() => clients.delete(connectionId))
    clients.set(connectionId, client)
  }
  return client
}

export function forgetSessionClient(connectionId: string): void {
  clients.delete(connectionId)
}

/** Is this session key currently authorised on the account (and until when)? */
export async function sessionKeyStatus(
  account: string,
  sessionKey: string,
  sessionAddress: string,
): Promise<{ active: boolean; validUntil?: number; scopes?: SessionSignerKnownScope[] }> {
  const client = await createSecureClient({ signer: privateKey(sessionKey), wallet: account })
  const keys = await client.fetchSessionKeys()
  const match = keys.find((k) => k.address.toLowerCase() === sessionAddress.toLowerCase())
  return match
    ? { active: true, validUntil: match.validUntil * 1000, scopes: match.scopes as SessionSignerKnownScope[] }
    : { active: false }
}

/** Shares are traded in hundredths; never round up past what the account holds. */
const floorShares = (shares: number) => Math.floor(shares * 100) / 100

function refusal(message: string): ActionResult {
  return { ok: false, headline: 'Polymarket refused the order', detail: message.slice(0, 80) }
}

export async function executePolymarket(input: {
  connectionId: string
  account: string
  sessionKey: string
  action: PredictionAction
  holding: PredictionPosition
}): Promise<ActionResult> {
  const available = await tradingAvailability()
  if (!available.allowed)
    return { ok: false, headline: available.reason ?? 'Polymarket trading is unavailable' }
  const { action, holding } = input
  const builderCode = env.POLYMARKET_BUILDER_CODE || undefined
  try {
    const client = await sessionClient(input.connectionId, input.account, input.sessionKey)
    if (action.kind === 'sell') {
      // The reviewed shares when there are some; else worked out from the holding now.
      const shares =
        action.shares ??
        floorShares(action.percent === 100 ? holding.shares : holding.shares * (action.percent / 100))
      if (shares <= 0) return { ok: false, headline: 'Nothing to sell', detail: 'The holding is too small' }
      // The worst price that still fills the whole size right now: the order may not sell below it.
      const minPrice = await client.estimateMarketPrice({
        assetId: holding.tokenId,
        side: OrderSide.SELL,
        shares,
        orderType: OrderType.FAK,
      })
      const response = await client.placeMarketOrder({
        assetId: holding.tokenId,
        side: OrderSide.SELL,
        shares,
        minPrice,
        orderType: OrderType.FAK,
        builderCode,
      })
      if (!response.ok) return refusal(response.message)
      const sold = Number(response.makingAmount)
      const received = Number(response.takingAmount)
      return {
        ok: true,
        headline:
          response.status === 'delayed'
            ? `Selling ${formatQty(shares)} ${holding.outcome}…`
            : `Sold ${formatQty(sold)} ${holding.outcome} at ~${formatCents(sold ? received / sold : minPrice)}`,
        detail:
          response.status === 'delayed' ? 'Polymarket is still matching it' : `${formatUsd(received)} back`,
        venueRef: response.orderId,
      }
    }

    const maxPrice = await client.estimateMarketPrice({
      assetId: holding.tokenId,
      side: OrderSide.BUY,
      amount: action.usd,
      orderType: OrderType.FAK,
    })
    const response = await client.placeMarketOrder({
      assetId: holding.tokenId,
      side: OrderSide.BUY,
      amount: action.usd,
      maxPrice,
      orderType: OrderType.FAK,
      builderCode,
    })
    if (!response.ok) return refusal(response.message)
    const spent = Number(response.makingAmount)
    const shares = Number(response.takingAmount)
    return {
      ok: true,
      headline:
        response.status === 'delayed'
          ? `Buying $${action.usd} of ${holding.outcome}…`
          : `Bought ${formatQty(shares)} ${holding.outcome} at ~${formatCents(shares ? spent / shares : maxPrice)}`,
      detail: response.status === 'delayed' ? 'Polymarket is still matching it' : `${formatUsd(spent)} spent`,
      venueRef: response.orderId,
    }
  } catch (error) {
    return failed(error, input.connectionId)
  }
}

function failed(error: unknown, connectionId: string): ActionResult {
  const name = (error as InsufficientLiquidityError | Error)?.name ?? ''
  if (/InsufficientLiquidity/i.test(name)) {
    return {
      ok: false,
      headline: 'Not enough on the other side',
      detail: 'Too few orders to fill this now',
    }
  }
  forgetSessionClient(connectionId)
  return {
    ok: false,
    headline: 'Couldn’t reach Polymarket',
    detail: error instanceof Error ? error.message.slice(0, 80) : 'Try again in a moment',
  }
}

/**
 * A new bet on any open market. A market bet spends the dollars now, at no
 * worse than the price the read-back showed (plus a small allowance); a limit
 * bet rests at its price for exactly the reviewed shares until it fills or is
 * cancelled.
 */
export async function placePolymarketBet(input: {
  connectionId: string
  account: string
  sessionKey: string
  order: BetOrder
}): Promise<ActionResult> {
  const available = await tradingAvailability()
  if (!available.allowed)
    return { ok: false, headline: available.reason ?? 'Polymarket trading is unavailable' }
  const { order } = input
  const builderCode = env.POLYMARKET_BUILDER_CODE || undefined
  try {
    const client = await sessionClient(input.connectionId, input.account, input.sessionKey)
    if (order.limitPrice !== undefined && order.shares !== undefined) {
      const response = await client.placeLimitOrder({
        assetId: order.tokenId,
        price: order.limitPrice,
        size: order.shares,
        side: OrderSide.BUY,
        builderCode,
      })
      if (!response.ok) return refusal(response.message)
      const got = Number(response.takingAmount)
      const at = exactCents(order.limitPrice)
      const pays = `Pays ${formatUsd(order.shares)} if ${order.outcome}`
      if (response.status === 'matched')
        return {
          ok: true,
          headline: `Bet ${formatShares(got || order.shares)} ${order.outcome} at ${at}`,
          detail: pays,
          venueRef: response.orderId,
        }
      return {
        ok: true,
        headline:
          got > 0
            ? `${formatShares(got)} ${order.outcome} filled, the rest waits at ${at}`
            : `Bet waiting: ${formatShares(order.shares)} ${order.outcome} at ${at}`,
        detail:
          response.status === 'delayed' ? 'Polymarket is still matching it' : `${pays} · Cancel any time`,
        venueRef: response.orderId,
      }
    }

    const maxPrice = await client.estimateMarketPrice({
      assetId: order.tokenId,
      side: OrderSide.BUY,
      amount: order.usd,
      orderType: OrderType.FAK,
    })
    if (order.worstPrice !== undefined) {
      const allowance = Math.max(BETS.priceMoveMin, order.worstPrice * BETS.priceMoveShare)
      if (maxPrice > order.worstPrice + allowance)
        return {
          ok: false,
          headline: 'The price moved',
          detail: `${exactCents(order.worstPrice)} → ${exactCents(maxPrice)} · Review it again`,
        }
    }
    const response = await client.placeMarketOrder({
      assetId: order.tokenId,
      side: OrderSide.BUY,
      amount: order.usd,
      maxPrice,
      orderType: OrderType.FAK,
      builderCode,
    })
    if (!response.ok) return refusal(response.message)
    const spent = Number(response.makingAmount)
    const shares = Number(response.takingAmount)
    return {
      ok: true,
      headline:
        response.status === 'delayed'
          ? `Betting $${order.usd} on ${order.outcome}…`
          : `Bet ${formatShares(shares)} ${order.outcome} at ~${formatCents(shares ? spent / shares : maxPrice)}`,
      detail:
        response.status === 'delayed'
          ? 'Polymarket is still matching it'
          : `${formatUsd(spent)} spent · Pays ${formatUsd(shares)} if ${order.outcome}`,
      venueRef: response.orderId,
    }
  } catch (error) {
    return failed(error, input.connectionId)
  }
}

/** Cancel a bet waiting at Polymarket (only ones this session key placed: the owner's need the owner). */
export async function cancelPolymarketOrder(input: {
  connectionId: string
  account: string
  sessionKey: string
  order: VenueOrder
}): Promise<ActionResult> {
  const available = await tradingAvailability()
  if (!available.allowed)
    return { ok: false, headline: available.reason ?? 'Polymarket trading is unavailable' }
  const { order } = input
  const what = `${order.symbol} at ${order.price === null ? '' : exactCents(order.price)}`.trim()
  try {
    const client = await sessionClient(input.connectionId, input.account, input.sessionKey)
    const response = await client.cancelOrder({ orderId: order.orderId })
    if ((response.canceled as string[]).includes(order.orderId))
      return { ok: true, headline: `Cancelled: ${what}`, detail: order.bet?.question.slice(0, 80) }
    const why = (response.notCanceled as Record<string, string>)[order.orderId]
    return {
      ok: false,
      headline: 'Polymarket kept the order',
      detail: (why ?? 'It may have filled').slice(0, 80),
    }
  } catch (error) {
    return failed(error, input.connectionId)
  }
}

/** Most open orders read per refresh: far more than anyone keeps waiting. */
const ORDERS_READ_MAX = 100

/**
 * Every bet waiting on this Deposit Wallet, whoever placed it (Sōba's session
 * key or the owner on Polymarket), named by its market's question.
 */
export async function listPolymarketOrders(input: {
  connectionId: string
  account: string
  sessionKey: string
  mode: Mode
}): Promise<VenueOrder[]> {
  const client = await sessionClient(input.connectionId, input.account, input.sessionKey)
  const ours = privateKeyToAccount(input.sessionKey as `0x${string}`).address.toLowerCase()
  type Row = Awaited<
    ReturnType<ReturnType<SecureClient['listWalletOpenOrders']>['firstPage']>
  >['items'][number]
  const rows: Row[] = []
  for await (const page of client.listWalletOpenOrders()) {
    rows.push(...page.items)
    if (rows.length >= ORDERS_READ_MAX) break
  }
  const names = await betMarketRefs(rows.map((r) => r.conditionId)).catch(
    () => new Map<string, { question: string; slug: string | null }>(),
  )
  return rows.map((r): VenueOrder => {
    const ref = names.get(r.conditionId)
    return {
      connectionId: input.connectionId,
      venue: 'polymarket',
      mode: input.mode,
      orderId: r.id,
      symbol: r.outcome,
      instrument: r.assetId,
      side: r.side.toUpperCase() === 'SELL' ? 'sell' : 'buy',
      kind: 'limit',
      price: Number(r.price),
      triggerPrice: null,
      size: Math.max(0, Number(r.originalSize) - Number(r.sizeMatched)),
      reduceOnly: false,
      placedAt: Date.parse(r.createdAt) || Date.now(),
      bet: {
        question: ref?.question ?? r.outcome,
        outcome: r.outcome,
        tokenId: r.assetId,
        slug: ref?.slug ?? null,
      },
      cancellable: r.signerAddress.toLowerCase() === ours,
    }
  })
}
