import type { Mode } from '@soba/core'
import { isSwapQuote, Omniston, type Quote, type QuoteRequest } from '@ston-fi/omniston-sdk'
import { Address, Cell } from '@ton/core'
import { parseUnits } from 'viem'
import type { TonMessage } from '../ton/connect'

/**
 * TON swaps from the user's own wallet through Omniston, STON.fi's RFQ
 * aggregator over TON's DEXs. Sōba asks for a quote, takes the first good one,
 * has Omniston build the swap for the wallet's address, and passes every
 * message on in order with its state init ("preserve every message, its order,
 * and state init": STON.fi's TON wallet guide). The wallet approves it once:
 * TON has no token approvals.
 *
 * Mainnet only. Omniston has no testnet, and STON.fi's documented testnet
 * router fails its own get-methods (exit code 9 through toncenter and a
 * liteserver, checked 2026-11-25), so Testnet says so instead of failing.
 */

/** USD₮ on TON mainnet (Tether's jetton master). */
export const TON_USDT = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs'
const OMNISTON_URL = 'wss://omni-ws.ston.fi'
/** How long to wait for Omniston's first quote. */
const QUOTE_WAIT_MS = 8_000
/** The most the price may move between the quote and the fill: 1%, in millionths. */
const SLIPPAGE_PIPS = 10_000
const SLIPPAGE = SLIPPAGE_PIPS / 1_000_000

/** Why a TON wallet can't swap on Testnet, in the app's words. */
export const TON_TESTNET_SWAPS = ['TON swaps run on Mainnet only', 'No TON testnet exchange is working']

/** What TON swaps: TON against USD₮, with each coin's decimals. */
export const TON_SWAP = {
  quote: 'USDT',
  coins: [
    { symbol: 'TON', decimals: 9 },
    { symbol: 'USDT', decimals: 6 },
  ],
} as const

export interface TonSwapPlan {
  /** Coin units sold and expected back (after fees), and the least the swap accepts. */
  sell: { symbol: string; amount: number }
  buy: { symbol: string; amount: number; min: number }
  /** The messages the wallet signs, in order, built for this wallet. */
  build: (wallet: string) => Promise<TonMessage[]>
}

let omniston: Omniston | null = null
function client(): Omniston {
  omniston ??= new Omniston({ apiUrl: OMNISTON_URL })
  return omniston
}

function assetId(symbol: string): QuoteRequest['inputAsset'] {
  return symbol === 'TON'
    ? { chain: { $case: 'ton', value: { kind: { $case: 'native', value: {} } } } }
    : { chain: { $case: 'ton', value: { kind: { $case: 'jetton', value: TON_USDT } } } }
}

/** The first swap quote Omniston streams for this trade, or an error after a few seconds. */
function firstQuote(request: QuoteRequest): Promise<Quote> {
  return new Promise((resolve, reject) => {
    let settled = false
    let subscription: { unsubscribe: () => void } | null = null
    const done = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      subscription?.unsubscribe()
      fn()
    }
    const timer = setTimeout(() => done(() => reject(new Error('No TON quote right now'))), QUOTE_WAIT_MS)
    subscription = client()
      .requestForQuote(request)
      .subscribe({
        next(event) {
          if (event.$case === 'quoteUpdated' && isSwapQuote(event.value)) done(() => resolve(event.value))
          if (event.$case === 'unsubscribed') done(() => reject(new Error('No TON quote right now')))
        },
        error(error) {
          done(() => reject(new Error(error.message || 'Omniston didn’t answer')))
        },
      })
    if (settled) subscription.unsubscribe()
  })
}

/** Omniston's hex BoCs as TON Connect's base64, every message kept (with its state init). */
export function omnistonMessages(
  messages: { targetAddress: string; sendAmount: string; payload: string; jettonWalletStateInit?: string }[],
): TonMessage[] {
  return messages.map((m) => ({
    address: m.targetAddress,
    amount: m.sendAmount,
    ...(m.payload ? { payload: Cell.fromHex(m.payload).toBoc().toString('base64') } : {}),
    ...(m.jettonWalletStateInit
      ? { stateInit: Cell.fromHex(m.jettonWalletStateInit).toBoc().toString('base64') }
      : {}),
  }))
}

/** Quote `amount` of `sell` for `buy` on TON mainnet; `build` makes the wallet's messages for it. */
export async function planTonSwap(input: {
  sell: string
  buy: string
  amount: number
}): Promise<TonSwapPlan> {
  const sellCoin = TON_SWAP.coins.find((c) => c.symbol === input.sell)
  const buyCoin = TON_SWAP.coins.find((c) => c.symbol === input.buy)
  if (!sellCoin || !buyCoin || sellCoin === buyCoin) throw new Error('On TON, swaps are TON and USD₮')
  const quote = await firstQuote({
    inputAsset: assetId(sellCoin.symbol),
    outputAsset: assetId(buyCoin.symbol),
    amount: {
      $case: 'inputUnits',
      value: parseUnits(input.amount.toFixed(sellCoin.decimals), sellCoin.decimals).toString(),
    },
    settlementParams: [
      {
        params: {
          $case: 'swap',
          value: { maxPriceSlippagePips: SLIPPAGE_PIPS, flexibleIntegratorFee: true },
        },
      },
    ],
  })
  const out = Number(quote.outputUnits) / 10 ** buyCoin.decimals
  return {
    sell: { symbol: sellCoin.symbol, amount: Number(quote.inputUnits) / 10 ** sellCoin.decimals },
    buy: { symbol: buyCoin.symbol, amount: out, min: out * (1 - SLIPPAGE) },
    build: async (wallet) => {
      const tx = await client().tonBuildSwap({
        quoteId: quote.quoteId,
        transferSrcAddress: { chain: { $case: 'ton', value: Address.parse(wallet).toString() } },
      })
      return omnistonMessages(tx.messages)
    },
  }
}

/** One coin's price in the other side of the TON pair, from a small real quote. */
export async function tonSpotPrice(mode: Mode, coin: string): Promise<number | null> {
  if (mode !== 'live') return null
  if (coin === TON_SWAP.quote) return 1
  const plan = await planTonSwap({ sell: coin, buy: TON_SWAP.quote, amount: 1 })
  return plan.buy.amount > 0 ? plan.buy.amount / plan.sell.amount : null
}
