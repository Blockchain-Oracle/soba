import { VENUES } from '@soba/core'
import { formatQty } from '../../cards/numbers'
import type { ConnectionRow } from '../../connections/repo'
import { isServerWallet, serverEvmSendTx, serverTonSend, walletName } from '../../demo/wallet'
import { publicClientFor } from '../evm/balances'
import { caip, chainByKey, explorerTxUrl, type WalletChain, walletChains } from '../evm/chains'
import { type EvmTx, wcSendTx } from '../evm/walletconnect'
import { usdPrice } from '../prices'
import { explain, type SendOutcome } from '../send'
import { waitForTonTx } from '../ton/chain'
import { tonSendMessages } from '../ton/connect'
import {
  approvalTx,
  type EvmCoin,
  evmCoin,
  evmSwapScope,
  evmSwapsEnabled,
  isExactProxyApproval,
  NATIVE,
  proxyAllowance,
  uniswapQuote,
  uniswapSwapTx,
  unitsForUsd,
} from './evm'
import { planTonSwap, TON_SWAP, TON_TESTNET_SWAPS, tonSpotPrice } from './ton'

/**
 * Swaps from a connected wallet (Trust over WalletConnect, Gram over TON
 * Connect): which networks and coins swap, the read-back quote, and the run
 * itself, which waits for the person in their wallet. One side of every swap
 * is the network's quote coin (USDC on EVM, USD₮ on TON).
 */

/** The network key a TON wallet swaps on (wallet holdings call it "TON"). */
export const TON_NETWORK = 'ton'
/** How long Sōba watches for an EVM transaction to be mined after approval. */
const RECEIPT_MS = 120_000

export interface WalletSwapNetwork {
  key: string
  name: string
  quote: string
  coins: string[]
  /** Only the native coin can be sold here (no approval proxy on this chain). */
  nativeOnly: boolean
}

/** Why this wallet can't swap at all right now, or null when it can. */
export function walletSwapsOff(conn: ConnectionRow): string[] | null {
  if (conn.venue === 'gram') return conn.mode === 'live' ? null : TON_TESTNET_SWAPS
  if (conn.venue !== 'trust') return ['This wallet doesn’t swap here']
  if (!evmSwapsEnabled()) return ['Swaps from wallets aren’t set up yet', 'Sōba needs its Uniswap key']
  return walletSwapNetworks(conn).length
    ? null
    : ['No network here swaps on Uniswap', 'Approve Sepolia or Base in Trust']
}

function approvedChains(conn: ConnectionRow): WalletChain[] {
  const approved = Array.isArray(conn.meta.chains) ? (conn.meta.chains as string[]) : []
  return walletChains(conn.mode).filter((c) => approved.includes(caip(c)))
}

/** The networks this wallet swaps on, with their coins (the quote coin first is left out of `coins`). */
export function walletSwapNetworks(conn: ConnectionRow): WalletSwapNetwork[] {
  if (conn.venue === 'gram') {
    if (conn.mode !== 'live') return []
    return [
      {
        key: TON_NETWORK,
        name: 'TON',
        quote: TON_SWAP.quote,
        coins: TON_SWAP.coins.map((c) => c.symbol).filter((c) => c !== TON_SWAP.quote),
        nativeOnly: false,
      },
    ]
  }
  if (conn.venue !== 'trust' || !evmSwapsEnabled()) return []
  return approvedChains(conn).flatMap((chain) => {
    const scope = evmSwapScope(chain)
    if (!scope || !chain.tokens.some((t) => t.symbol === 'USDC')) return []
    const coins = [chain.native, ...chain.tokens.map((t) => t.symbol).filter((s) => s !== 'USDC')]
    return [{ key: chain.key, name: chain.name, quote: 'USDC', coins, nativeOnly: scope === 'native' }]
  })
}

export interface WalletSwapOrder {
  sell: string
  buy: string
  amountUsd: number
  network: string
}

/** What a swap will do, for the read-back: amounts, the least it accepts, and how many wallet prompts. */
export interface WalletSwapQuote {
  sell: { symbol: string; amount: number }
  buy: { symbol: string; amount: number; min: number }
  /** Wallet prompts: 1 for the swap, 2 when a token needs its approval first. */
  prompts: number
  network: string
  gasUsd: number | null
}

function networkOf(conn: ConnectionRow, key: string): WalletSwapNetwork {
  const network = walletSwapNetworks(conn).find((n) => n.key === key)
  if (!network) throw new Error('That network doesn’t swap from this wallet')
  return network
}

function checkPair(network: WalletSwapNetwork, order: WalletSwapOrder): void {
  const { quote } = network
  if (order.sell === order.buy) throw new Error('Pick two different coins')
  const coin = order.sell === quote ? order.buy : order.buy === quote ? order.sell : null
  if (!coin || !network.coins.includes(coin))
    throw new Error(`${order.sell} to ${order.buy} doesn’t swap on ${network.name}`)
  if (network.nativeOnly && order.sell === quote)
    throw new Error(`On ${network.name}, Uniswap can only sell ${network.coins[0]}`)
}

async function sellAmount(symbol: string, amountUsd: number): Promise<{ price: number; amount: number }> {
  const price = await usdPrice(symbol)
  if (!price) throw new Error(`No price for ${symbol} right now`)
  return { price, amount: amountUsd / price }
}

interface EvmPlan {
  chain: WalletChain
  sell: EvmCoin
  buy: EvmCoin
  amountIn: bigint
}

async function evmPlan(order: WalletSwapOrder): Promise<EvmPlan> {
  const chain = chainByKey(order.network)
  if (!chain) throw new Error('Unknown network')
  const [sell, buy] = await Promise.all([evmCoin(chain, order.sell), evmCoin(chain, order.buy)])
  if (!sell || !buy) throw new Error(`${order.sell} to ${order.buy} doesn’t swap on ${chain.name}`)
  const { price } = await sellAmount(order.sell, order.amountUsd)
  return { chain, sell, buy, amountIn: unitsForUsd(order.amountUsd, price, sell.decimals) }
}

const units = (raw: bigint, decimals: number) => Number(raw) / 10 ** decimals

/** Quote a swap from this wallet for its read-back. Nothing is sent. */
export async function quoteWalletSwap(conn: ConnectionRow, order: WalletSwapOrder): Promise<WalletSwapQuote> {
  const network = networkOf(conn, order.network)
  checkPair(network, order)
  if (conn.venue === 'gram') {
    const { amount } = await sellAmount(order.sell, order.amountUsd)
    const plan = await planTonSwap({ sell: order.sell, buy: order.buy, amount })
    return { sell: plan.sell, buy: plan.buy, prompts: 1, network: network.name, gasUsd: null }
  }
  const plan = await evmPlan(order)
  const owner = conn.accountRef as `0x${string}`
  const [quote, allowance] = await Promise.all([
    uniswapQuote({
      chain: plan.chain,
      swapper: owner,
      sell: plan.sell,
      buy: plan.buy,
      amountIn: plan.amountIn,
    }),
    plan.sell.address === NATIVE
      ? Promise.resolve(null)
      : proxyAllowance(plan.chain, owner, plan.sell.address),
  ])
  return {
    sell: { symbol: plan.sell.symbol, amount: units(plan.amountIn, plan.sell.decimals) },
    buy: {
      symbol: plan.buy.symbol,
      amount: units(quote.amountOut, plan.buy.decimals),
      min: units(quote.minOut, plan.buy.decimals),
    },
    prompts: allowance !== null && allowance < plan.amountIn ? 2 : 1,
    network: network.name,
    gasUsd: quote.gasUsd,
  }
}

/** One coin's price in the network's quote coin, from a real quote of about $25 (what a swap would get). */
export async function walletSpotPrice(
  conn: ConnectionRow,
  coin: string,
  network: string,
): Promise<number | null> {
  const net = networkOf(conn, network)
  if (coin === net.quote) return 1
  if (conn.venue === 'gram') return tonSpotPrice(conn.mode, coin)
  const plan = await evmPlan({ sell: coin, buy: net.quote, amountUsd: 25, network })
  const quote = await uniswapQuote({
    chain: plan.chain,
    swapper: conn.accountRef as `0x${string}`,
    sell: plan.sell,
    buy: plan.buy,
    amountIn: plan.amountIn,
  })
  const sold = units(plan.amountIn, plan.sell.decimals)
  return sold > 0 ? units(quote.amountOut, plan.buy.decimals) / sold : null
}

async function sendAndWait(
  conn: ConnectionRow,
  chain: WalletChain,
  tx: EvmTx,
): Promise<{ hash: `0x${string}`; status: 'success' | 'reverted' | 'pending' }> {
  const hash = isServerWallet(conn)
    ? await serverEvmSendTx(conn, chain.key, tx)
    : await wcSendTx({ topic: String(conn.meta.topic ?? ''), chain, tx })
  const receipt = await publicClientFor(chain)
    .waitForTransactionReceipt({ hash, timeout: RECEIPT_MS })
    .catch(() => null)
  return { hash, status: receipt ? receipt.status : 'pending' }
}

/**
 * Run a swap in the person's wallet and wait for the answers: the approval
 * first when a token needs one (exact amount, mined before the swap is even
 * quoted), then a fresh quote and the swap itself. Resolves with what
 * happened, in a line, with the explorer link.
 */
export async function runWalletSwap(conn: ConnectionRow, order: WalletSwapOrder): Promise<SendOutcome> {
  const wallet = walletName(conn)
  try {
    const network = networkOf(conn, order.network)
    checkPair(network, order)
    if (conn.venue === 'gram') {
      const { amount } = await sellAmount(order.sell, order.amountUsd)
      const plan = await planTonSwap({ sell: order.sell, buy: order.buy, amount })
      const messages = await plan.build(conn.accountRef)
      const boc = isServerWallet(conn)
        ? await serverTonSend(conn, messages)
        : await tonSendMessages({ connectionId: conn.id, mode: conn.mode, messages })
      const landed = await waitForTonTx(boc, conn.mode)
      const headline = `Swapped ${formatQty(plan.sell.amount)} ${plan.sell.symbol} for about ${formatQty(plan.buy.amount)} ${plan.buy.symbol}`
      return landed
        ? { ok: true, headline, detail: 'Confirmed on TON', url: landed.url, ref: landed.hash }
        : { ok: true, headline, detail: 'Approved; landing on TON shortly' }
    }

    const plan = await evmPlan(order)
    const owner = conn.accountRef as `0x${string}`
    if (plan.sell.address !== NATIVE) {
      const allowance = await proxyAllowance(plan.chain, owner, plan.sell.address)
      if (allowance < plan.amountIn) {
        const approval = approvalTx(owner, plan.sell.address, plan.amountIn)
        if (!isExactProxyApproval(approval, plan.amountIn)) throw new Error('Approval check failed')
        const approved = await sendAndWait(conn, plan.chain, approval)
        if (approved.status !== 'success')
          return {
            ok: false,
            headline:
              approved.status === 'reverted' ? 'The approval failed' : 'The approval is still landing',
            detail: `Nothing was swapped. Try again in a minute`,
            url: explorerTxUrl(plan.chain, approved.hash) ?? undefined,
            ref: approved.hash,
          }
      }
    }
    // A fresh quote now that the approval is mined: quotes go stale in about 30 seconds.
    const quote = await uniswapQuote({
      chain: plan.chain,
      swapper: owner,
      sell: plan.sell,
      buy: plan.buy,
      amountIn: plan.amountIn,
    })
    const tx = await uniswapSwapTx({ chain: plan.chain, swapper: owner, quote })
    const swapped = await sendAndWait(conn, plan.chain, tx)
    const url = explorerTxUrl(plan.chain, swapped.hash) ?? undefined
    const sold = `${formatQty(units(plan.amountIn, plan.sell.decimals))} ${plan.sell.symbol}`
    const got = `${formatQty(units(quote.amountOut, plan.buy.decimals))} ${plan.buy.symbol}`
    if (swapped.status === 'reverted')
      return {
        ok: false,
        headline: 'The swap didn’t go through',
        detail: `The price moved past the limit on ${plan.chain.name}; nothing was swapped`,
        url,
        ref: swapped.hash,
      }
    return {
      ok: true,
      headline: `Swapped ${sold} for about ${got}`,
      detail:
        swapped.status === 'success'
          ? `Confirmed on ${plan.chain.name}`
          : `Approved; landing on ${plan.chain.name} shortly`,
      url,
      ref: swapped.hash,
    }
  } catch (error) {
    const known = error instanceof Error && !/^(Unexpected|Swap )/.test(error.message) ? error.message : null
    const outcome = explain(error, wallet)
    return outcome.headline.endsWith('didn’t send it') && known
      ? { ok: false, headline: known, detail: 'Nothing was swapped' }
      : outcome
  }
}

/** The quote coin a wallet's networks swap against, for its card and the website. */
export function walletQuoteCoin(conn: ConnectionRow): string {
  return conn.venue === 'gram' ? TON_SWAP.quote : 'USDC'
}
