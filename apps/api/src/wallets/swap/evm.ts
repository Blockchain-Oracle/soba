import { decodeFunctionData, encodeFunctionData, erc20Abi, getAddress, parseUnits } from 'viem'
import { env } from '../../env'
import { publicClientFor } from '../evm/balances'
import type { WalletChain } from '../evm/chains'
import type { EvmTx } from '../evm/walletconnect'

/**
 * EVM swaps from the user's own wallet, built by the Uniswap API and approved
 * in the wallet over WalletConnect (eth_sendTransaction only: no typed-data
 * signatures, so the session Trust already has works).
 *
 * - Selling the chain's own coin (ETH, POL, BNB): one prompt, the swap.
 * - Selling a token: an exact-amount `approve` for Uniswap's swap proxy when
 *   the allowance is short (`x-permit2-disabled`, Uniswap's no-Permit2 flow),
 *   then the swap: two prompts, one when the allowance is already there.
 *
 * Every transaction is checked before the wallet sees it: the router or proxy
 * address for that chain, the chain, the sender, a value only when selling the
 * native coin, and calldata present. The quote's minimum output and deadline
 * protect a late approval: it reverts rather than filling worse.
 */

const API = 'https://trade-api.gateway.uniswap.org/v1'
/** The native coin, as the Uniswap API names it. */
export const NATIVE = '0x0000000000000000000000000000000000000000' as const
/** Uniswap's approval proxy for the no-Permit2 flow: one CREATE2 address on every chain it's on. */
export const UNISWAP_PROXY = '0x0000000085E102724e78eCd2F45DC9cA239Affad' as const
/** Universal Router 2.1.2 per chain (developers.uniswap.org, supported chains, 2026-11-25). */
const ROUTER: Record<number, `0x${string}`> = {
  1: '0x23617e59A5925b2A4Bf75d73ff6711cD0b29De85',
  56: '0xDc264714F68d84CF29BC605589405E78bDBE7C9f',
  137: '0xDc264714F68d84CF29BC605589405E78bDBE7C9f',
  8453: '0xd6145b2D3F379919E8CdEda7B97e37c4b2Ca9c40',
  42161: '0x2d01411773c8C24805306E89A41F7855C3c4Fe65',
  84532: '0x8702463e73f74d0b6765aBceb314Ef07aCb92650',
  11155111: '0x7E4f6c5e954Da5c61B3423D81E2277431Ac043f3',
}
/** Chains with the proxy (no-Permit2 workflow page): token sells need it. Base Sepolia has none. */
const PROXY_CHAINS = new Set([1, 56, 137, 8453, 42161, 11155111])
/** 0.5%: the most the output may fall short of the quote. */
const SLIPPAGE_PCT = 0.5
/** How long the swap stays valid on-chain: the wallet's 5-minute approval window plus a margin. */
const DEADLINE_S = 6 * 60

export function evmSwapsEnabled(): boolean {
  return Boolean(env.UNISWAP_API_KEY)
}

/** What swaps on a chain here: every coin, only selling the native coin, or nothing (no Uniswap API there). */
export function evmSwapScope(chain: WalletChain): 'all' | 'native' | null {
  const id = chain.chain.id
  if (!ROUTER[id]) return null
  return PROXY_CHAINS.has(id) ? 'all' : 'native'
}

export class UniswapError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message)
  }
}

async function call<T>(path: string, body: unknown, permit2Disabled: boolean): Promise<T> {
  if (!env.UNISWAP_API_KEY) throw new UniswapError(401, 'NoKey', 'Swaps from wallets aren’t set up yet')
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: {
      'x-api-key': env.UNISWAP_API_KEY,
      'content-type': 'application/json',
      accept: 'application/json',
      ...(permit2Disabled ? { 'x-permit2-disabled': 'true' } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
  if (!response.ok) {
    const code = typeof data?.errorCode === 'string' ? data.errorCode : undefined
    throw new UniswapError(response.status, code, plainError(response.status, code))
  }
  return data as T
}

/** Uniswap's errors as one short line people understand. */
function plainError(status: number, code: string | undefined): string {
  if (status === 401 || status === 403) return 'Swaps from wallets aren’t set up yet'
  if (status === 429) return 'Too many swaps at once; try again shortly'
  if (code === 'NoRouteFoundError' || code === 'UnsupportedTokenError' || status === 404)
    return 'No route for this swap right now'
  if (code === 'QuoteAmountTooLowError') return 'Too small to swap'
  return 'Uniswap didn’t answer; try again'
}

export interface EvmCoin {
  symbol: string
  /** NATIVE for the chain's own coin. */
  address: `0x${string}`
  decimals: number
}

/** A coin on a chain as the swap sees it: its address and decimals (read from the token). */
export async function evmCoin(chain: WalletChain, symbol: string): Promise<EvmCoin | null> {
  if (symbol === chain.native) return { symbol, address: NATIVE, decimals: 18 }
  const token = chain.tokens.find((t) => t.symbol === symbol)
  if (!token) return null
  const decimals = Number(
    await publicClientFor(chain).readContract({
      address: token.address,
      abi: erc20Abi,
      functionName: 'decimals',
    }),
  )
  return { symbol, address: token.address, decimals }
}

interface QuoteResponse {
  routing: string
  quote: {
    output?: { amount?: string; minimumAmount?: string }
    gasFeeUSD?: string
    priceImpact?: number
  } & Record<string, unknown>
}

export interface EvmQuote {
  sell: EvmCoin
  buy: EvmCoin
  amountIn: bigint
  amountOut: bigint
  minOut: bigint
  gasUsd: number | null
  /** The raw quote, passed back to /swap unchanged. */
  raw: QuoteResponse['quote']
  routing: string
}

/** A quote for selling exactly `amountIn` of `sell` for `buy`, for this wallet on this chain. */
export async function uniswapQuote(input: {
  chain: WalletChain
  swapper: `0x${string}`
  sell: EvmCoin
  buy: EvmCoin
  amountIn: bigint
}): Promise<EvmQuote> {
  const id = input.chain.chain.id
  const response = await call<QuoteResponse>(
    '/quote',
    {
      type: 'EXACT_INPUT',
      amount: input.amountIn.toString(),
      tokenIn: input.sell.address,
      tokenOut: input.buy.address,
      tokenInChainId: id,
      tokenOutChainId: id,
      swapper: input.swapper,
      slippageTolerance: SLIPPAGE_PCT,
      routingPreference: 'BEST_PRICE',
      // Uniswap's own pools only: UniswapX needs a typed-data signature the wallet session can't give.
      protocols: ['V2', 'V3', 'V4'],
    },
    input.sell.address !== NATIVE,
  )
  const out = response.quote.output
  if (!['CLASSIC', 'WRAP', 'UNWRAP'].includes(response.routing) || !out?.amount)
    throw new UniswapError(404, 'NoRoute', 'No route for this swap right now')
  const amountOut = BigInt(out.amount)
  const minOut = out.minimumAmount
    ? BigInt(out.minimumAmount)
    : (amountOut * BigInt(Math.round((100 - SLIPPAGE_PCT) * 100))) / 10_000n
  const gas = Number(response.quote.gasFeeUSD)
  return {
    sell: input.sell,
    buy: input.buy,
    amountIn: input.amountIn,
    amountOut,
    minOut,
    gasUsd: Number.isFinite(gas) ? gas : null,
    raw: response.quote,
    routing: response.routing,
  }
}

/** How much of a token the swap proxy may already spend for this wallet. */
export async function proxyAllowance(
  chain: WalletChain,
  owner: `0x${string}`,
  token: `0x${string}`,
): Promise<bigint> {
  return publicClientFor(chain).readContract({
    address: token,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [owner, UNISWAP_PROXY],
  })
}

/** An approval of exactly this amount for the swap proxy: nothing standing is left behind. */
export function approvalTx(owner: `0x${string}`, token: `0x${string}`, amount: bigint): EvmTx {
  return {
    from: owner,
    to: token,
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [UNISWAP_PROXY, amount] }),
    value: 0n,
  }
}

interface SwapResponse {
  swap: { to: string; from?: string; data: string; value: string; chainId: number; gasLimit?: string }
}

/** The swap transaction for a quote, checked before any wallet sees it. */
export async function uniswapSwapTx(input: {
  chain: WalletChain
  swapper: `0x${string}`
  quote: EvmQuote
}): Promise<EvmTx> {
  const sellingNative = input.quote.sell.address === NATIVE
  const response = await call<SwapResponse>(
    '/swap',
    {
      quote: input.quote.raw,
      deadline: Math.floor(Date.now() / 1000) + DEADLINE_S,
      simulateTransaction: true,
      ...(sellingNative ? { safetyMode: 'SAFE' } : {}),
    },
    !sellingNative,
  )
  return checkedSwap(response.swap, { chain: input.chain, swapper: input.swapper, quote: input.quote })
}

/**
 * The allow-list: the swap goes to this chain's Universal Router (native
 * sells) or Uniswap's proxy (token sells), from this wallet, with value only
 * when selling the native coin, and real calldata. Anything else is refused.
 */
export function checkedSwap(
  swap: SwapResponse['swap'],
  ctx: { chain: WalletChain; swapper: `0x${string}`; quote: EvmQuote },
): EvmTx {
  const id = ctx.chain.chain.id
  const sellingNative = ctx.quote.sell.address === NATIVE
  const expected = sellingNative ? ROUTER[id] : UNISWAP_PROXY
  if (!expected || getAddress(swap.to) !== getAddress(expected)) throw new Error('Unexpected swap contract')
  if (swap.chainId !== id) throw new Error('Swap built for another network')
  if (swap.from && getAddress(swap.from) !== getAddress(ctx.swapper))
    throw new Error('Swap built for another wallet')
  if (!/^0x[0-9a-fA-F]{8,}$/.test(swap.data)) throw new Error('Swap has no calldata')
  const value = BigInt(swap.value || '0')
  if (sellingNative ? value !== ctx.quote.amountIn : value !== 0n)
    throw new Error('Swap sends the wrong amount')
  return {
    from: ctx.swapper,
    to: getAddress(swap.to),
    data: swap.data as `0x${string}`,
    value,
    ...(swap.gasLimit ? { gas: BigInt(swap.gasLimit) } : {}),
  }
}

/** An approval we built, read back: it approves only the proxy, only this amount. */
export function isExactProxyApproval(tx: EvmTx, amount: bigint): boolean {
  try {
    const decoded = decodeFunctionData({ abi: erc20Abi, data: tx.data })
    if (decoded.functionName !== 'approve') return false
    const [spender, value] = decoded.args as [`0x${string}`, bigint]
    return getAddress(spender) === getAddress(UNISWAP_PROXY) && value === amount
  } catch {
    return false
  }
}

/** Dollars of a coin as its units, rounded down to what the coin can hold. */
export function unitsForUsd(amountUsd: number, priceUsd: number, decimals: number): bigint {
  const amount = amountUsd / priceUsd
  return parseUnits(amount.toFixed(Math.min(decimals, 12)), decimals)
}
