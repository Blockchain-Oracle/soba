import type { Holding, Mode } from '@soba/core'
import { createPublicClient, erc20Abi, fallback, formatUnits, http, type PublicClient } from 'viem'
import { USER_AGENT } from '../../net/user-agent'
import { usdPrice } from '../prices'
import { type WalletChain, walletChains } from './chains'

/** Multicall3 (same address on every chain here; checked 2026-11-24). */
const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as const
const multicall3Abi = [
  {
    type: 'function',
    name: 'getEthBalance',
    stateMutability: 'view',
    inputs: [{ name: 'addr', type: 'address' }],
    outputs: [{ name: 'balance', type: 'uint256' }],
  },
] as const

/** Dust below this (in USD, or in units for unpriced coins) isn't worth a line on the lens. */
const DUST = 0.01

const clients = new Map<string, PublicClient>()

export function publicClientFor(chain: WalletChain): PublicClient {
  let client = clients.get(chain.key)
  if (!client) {
    client = createPublicClient({
      chain: chain.chain,
      transport: fallback(
        chain.rpcs.map((url) =>
          http(url, { timeout: 8_000, fetchOptions: { headers: { 'user-agent': USER_AGENT } } }),
        ),
      ),
      batch: { multicall: true },
    }) as PublicClient
    clients.set(chain.key, client)
  }
  return client
}

const decimalsCache = new Map<string, number>()

async function readChain(chain: WalletChain, address: `0x${string}`): Promise<Holding[]> {
  const client = publicClientFor(chain)
  const contracts = [
    { address: MULTICALL3, abi: multicall3Abi, functionName: 'getEthBalance', args: [address] } as const,
    ...chain.tokens.map(
      (t) => ({ address: t.address, abi: erc20Abi, functionName: 'balanceOf', args: [address] }) as const,
    ),
    ...chain.tokens.map((t) => ({ address: t.address, abi: erc20Abi, functionName: 'decimals' }) as const),
  ]
  const results = await client.multicall({ contracts, allowFailure: true })
  const holdings: Holding[] = []
  const push = async (asset: string, raw: bigint, decimals: number) => {
    const amount = Number(formatUnits(raw, decimals))
    const price = await usdPrice(asset)
    const valueUsd = price === null ? 0 : amount * price
    if ((price === null ? amount : valueUsd) < DUST) return
    holdings.push({ asset, amount, valueUsd, network: chain.name })
  }
  const native = results[0]
  if (native?.status === 'success') await push(chain.native, native.result as bigint, 18)
  for (const [i, token] of chain.tokens.entries()) {
    const balance = results[1 + i]
    const decimalsKey = `${chain.key}:${token.address}`
    const decimalsResult = results[1 + chain.tokens.length + i]
    if (decimalsResult?.status === 'success') decimalsCache.set(decimalsKey, Number(decimalsResult.result))
    const decimals = decimalsCache.get(decimalsKey)
    if (balance?.status === 'success' && decimals !== undefined)
      await push(token.symbol, balance.result as bigint, decimals)
  }
  return holdings
}

/**
 * Everything an address holds on the mode's chains, largest first. A chain
 * that doesn't answer is skipped (and named) rather than failing the wallet.
 */
export async function readEvmBalances(
  address: `0x${string}`,
  mode: Mode,
): Promise<{ holdings: Holding[]; missing: string[] }> {
  const chains = walletChains(mode)
  const settled = await Promise.allSettled(chains.map((c) => readChain(c, address)))
  const holdings = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : []))
  const missing = chains.filter((_, i) => settled[i]?.status === 'rejected').map((c) => c.name)
  return { holdings: holdings.sort((a, b) => b.valueUsd - a.valueUsd), missing }
}
