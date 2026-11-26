import { randomUUID } from 'node:crypto'
import type { EarnProduct, Holding, Mode } from '@soba/core'
import type { Exchange } from 'ccxt'
import { z } from 'zod'
import { formatQty } from '../../cards/numbers'
import type { ActionResult, EarnOrder } from '../types'
import { type CexCredentials, type CexVenue, type OkxRegion, userClient } from './exchange'

/**
 * Flexible savings on exchanges (plan R4-6), with the key the person already
 * gave Sōba: Binance Simple Earn flexible (the trading permission covers it)
 * and Bybit Flexible Saving (its key needs Bybit's "Earn" permission). Money
 * moves only between the person's own spot and savings on that exchange.
 * Neither exchange offers Earn on its testnet, so this is Mainnet only.
 */

/** Products shown per exchange: what's held, plus the coins most people keep. */
const SHOWN = 6
const ALWAYS = ['USDT', 'USDC']
const STABLE = new Set(['USDT', 'USDC', 'FDUSD'])

type Implicit = Record<string, (params?: Record<string, unknown>) => Promise<unknown>>
const call = (exchange: Exchange, method: string, params: Record<string, unknown> = {}) =>
  (exchange as unknown as Implicit)[method]!(params)

interface Raw {
  coin: string
  productId: string
  apy: number | null
  min: number
  open: boolean
}
interface Held {
  coin: string
  productId: string
  amount: number
  earned: number | null
}

// ── Binance Simple Earn flexible ───────────────────────────────────────────

const BinanceList = z.object({
  rows: z.array(
    z.object({
      asset: z.string(),
      productId: z.string(),
      latestAnnualPercentageRate: z.coerce.number().optional(),
      minPurchaseAmount: z.coerce.number().optional(),
      canPurchase: z.boolean().optional(),
      isSoldOut: z.boolean().optional(),
    }),
  ),
})
const BinancePositions = z.object({
  rows: z.array(
    z.object({
      asset: z.string(),
      productId: z.string(),
      totalAmount: z.coerce.number(),
      cumulativeTotalRewards: z.coerce.number().optional(),
    }),
  ),
})

async function binanceRead(exchange: Exchange): Promise<{ products: Raw[]; held: Held[] }> {
  const [list, positions] = await Promise.all([
    call(exchange, 'sapiGetSimpleEarnFlexibleList', { size: 100 }).then((b) => BinanceList.parse(b).rows),
    call(exchange, 'sapiGetSimpleEarnFlexiblePosition', { size: 100 }).then(
      (b) => BinancePositions.parse(b).rows,
    ),
  ])
  return {
    products: list.map((r) => ({
      coin: r.asset,
      productId: r.productId,
      apy: r.latestAnnualPercentageRate ?? null,
      min: r.minPurchaseAmount ?? 0,
      open: r.canPurchase !== false && r.isSoldOut !== true,
    })),
    held: positions.map((p) => ({
      coin: p.asset,
      productId: p.productId,
      amount: p.totalAmount,
      earned: p.cumulativeTotalRewards ?? null,
    })),
  }
}

// ── Bybit Flexible Saving ──────────────────────────────────────────────────

const BybitList = z.object({
  result: z.object({
    list: z.array(
      z.object({
        coin: z.string(),
        productId: z.string(),
        estimateApr: z.string().optional(),
        minStakeAmount: z.coerce.number().optional(),
        status: z.string().optional(),
      }),
    ),
  }),
})
const BybitPositions = z.object({
  result: z.object({
    list: z.array(
      z.object({
        coin: z.string(),
        productId: z.string(),
        amount: z.coerce.number(),
        totalPnl: z.coerce.number().optional(),
      }),
    ),
  }),
})

/** "3%", "3.25 %" → 0.03; anything else → null. */
const percent = (text: string | undefined) => {
  const n = Number.parseFloat(String(text ?? '').replace('%', ''))
  return Number.isFinite(n) ? n / 100 : null
}

async function bybitRead(exchange: Exchange): Promise<{ products: Raw[]; held: Held[] | null }> {
  const products = await call(exchange, 'publicGetV5EarnProduct', { category: 'FlexibleSaving' }).then(
    (b) => BybitList.parse(b).result.list,
  )
  // Positions need the key's Earn permission: without it, products still show, read-only.
  const held = await call(exchange, 'privateGetV5EarnPosition', { category: 'FlexibleSaving' })
    .then((b) => BybitPositions.parse(b).result.list)
    .catch(() => null)
  return {
    products: products.map((p) => ({
      coin: p.coin,
      productId: p.productId,
      apy: percent(p.estimateApr),
      min: p.minStakeAmount ?? 0,
      open: p.status !== 'NotAvailable',
    })),
    held:
      held?.map((p) => ({
        coin: p.coin,
        productId: p.productId,
        amount: p.amount,
        earned: p.totalPnl ?? null,
      })) ?? null,
  }
}

// ── One exchange ───────────────────────────────────────────────────────────

export function cexEarn(input: {
  connectionId: string
  venue: CexVenue
  mode: Mode
  creds: CexCredentials
  region?: OkxRegion
}): {
  earn: (holdings: Holding[]) => Promise<EarnProduct[]>
  earnMove: (order: EarnOrder) => Promise<ActionResult>
} | null {
  const { venue, mode } = input
  if (mode !== 'live' || (venue !== 'binance' && venue !== 'bybit')) return null
  let client: Promise<Exchange> | null = null
  const exchange = () => {
    client ??= userClient(venue, mode, input.creds, input.region, 'spot')
    client.catch(() => {
      client = null
    })
    return client
  }

  const earn = async (holdings: Holding[]): Promise<EarnProduct[]> => {
    const ex = await exchange()
    const read = venue === 'binance' ? await binanceRead(ex) : await bybitRead(ex)
    const unit = (coin: string) => {
      if (STABLE.has(coin)) return 1
      const h = holdings.find((x) => x.asset === coin)
      return h && h.amount > 0 ? h.valueUsd / h.amount : null
    }
    const wanted = new Set([
      ...(read.held ?? []).map((h) => h.coin),
      ...holdings
        .filter((h) => h.valueUsd >= 1)
        .sort((a, b) => b.valueUsd - a.valueUsd)
        .map((h) => h.asset),
      ...ALWAYS,
    ])
    const out: EarnProduct[] = []
    for (const coin of wanted) {
      const product = read.products.find((p) => p.coin === coin)
      if (!product) continue
      const mine = read.held?.find((h) => h.coin === coin)
      const available = holdings.find((h) => h.asset === coin)?.amount ?? 0
      const price = unit(coin)
      out.push({
        id: `${input.connectionId}:flex-${coin}`,
        key: `flex-${coin}`,
        connectionId: input.connectionId,
        venue,
        mode,
        kind: 'savings',
        name: 'Flexible savings',
        asset: coin,
        apy: product.apy,
        terms:
          venue === 'bybit'
            ? 'Take it out any time (Bybit may take up to 2 days when busy)'
            : 'Take it out any time',
        available,
        position:
          mine && mine.amount > 0
            ? { amount: mine.amount, valueUsd: mine.amount * (price ?? 0), earned: mine.earned }
            : null,
        signer: 'key',
        can:
          venue === 'bybit' && read.held === null
            ? []
            : [
                ...(product.open && available > Math.max(product.min, 0) ? (['deposit'] as const) : []),
                ...(mine && mine.amount > 0 ? (['withdraw'] as const) : []),
              ],
        ...(venue === 'bybit' && read.held === null
          ? { off: 'Give this Bybit key the "Earn" permission to use savings from Sōba' }
          : {}),
      })
      if (out.length >= SHOWN) break
    }
    return out
  }

  const earnMove = async (order: EarnOrder): Promise<ActionResult> => {
    const coin = order.product.asset
    const amount = Number(order.amount.toFixed(8))
    try {
      const ex = await exchange()
      const read = venue === 'binance' ? await binanceRead(ex) : await bybitRead(ex)
      const product = read.products.find((p) => p.coin === coin)
      if (!product) return { ok: false, headline: `No savings for ${coin} here now` }
      if (venue === 'binance') {
        if (order.action === 'deposit')
          await call(ex, 'sapiPostSimpleEarnFlexibleSubscribe', {
            productId: product.productId,
            amount,
            sourceAccount: 'SPOT',
          })
        else
          await call(ex, 'sapiPostSimpleEarnFlexibleRedeem', {
            productId: product.productId,
            redeemAll: order.all === true,
            ...(order.all ? {} : { amount }),
            destAccount: 'SPOT',
          })
      } else {
        await call(ex, 'privatePostV5EarnPlaceOrder', {
          category: 'FlexibleSaving',
          orderType: order.action === 'deposit' ? 'Stake' : 'Redeem',
          accountType: 'UNIFIED',
          amount: String(amount),
          coin,
          productId: product.productId,
          orderLinkId: randomUUID().replace(/-/g, '').slice(0, 32),
        })
      }
      return {
        ok: true,
        headline:
          order.action === 'deposit'
            ? `Put ${formatQty(amount)} ${coin} in flexible savings`
            : order.all
              ? `Took all your ${coin} out of savings`
              : `Took ${formatQty(amount)} ${coin} out of savings`,
        detail: order.action === 'deposit' ? 'It earns from today' : 'Back in spot',
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return {
        ok: false,
        headline: `${venue === 'binance' ? 'Binance' : 'Bybit'} refused it`,
        detail: /permission|10005|-2015/i.test(message)
          ? 'This key lacks the permission for savings'
          : message.replace(/^\w+\s+/, '').slice(0, 80),
      }
    }
  }

  return { earn, earnMove }
}
