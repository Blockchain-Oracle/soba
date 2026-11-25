import {
  buildHmacSignature,
  createSecureClient,
  type InsufficientLiquidityError,
  OrderSide,
  OrderType,
  type SessionSignerKnownScope,
} from '@polymarket/client'
import { privateKey } from '@polymarket/client/viem'
import { formatCents } from '@soba/glass-format'
import { formatQty, formatUsd } from '../../cards/numbers'
import { env } from '../../env'
import type { ActionResult, PredictionAction, PredictionPosition } from '../types'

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
  const { action, holding } = input
  const builderCode = env.POLYMARKET_BUILDER_CODE || undefined
  try {
    const client = await sessionClient(input.connectionId, input.account, input.sessionKey)
    if (action.kind === 'sell') {
      const shares = floorShares(
        action.percent === 100 ? holding.shares : holding.shares * (action.percent / 100),
      )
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
    const name = (error as InsufficientLiquidityError | Error)?.name ?? ''
    if (/InsufficientLiquidity/i.test(name)) {
      return {
        ok: false,
        headline: 'Not enough on the other side',
        detail: 'Too few orders to fill this now',
      }
    }
    forgetSessionClient(input.connectionId)
    return {
      ok: false,
      headline: 'Couldn’t reach Polymarket',
      detail: error instanceof Error ? error.message.slice(0, 80) : 'Try again in a moment',
    }
  }
}
