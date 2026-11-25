import { type Chain, createPublicClient, http, type PublicClient } from 'viem'
import { arbitrum, base, bsc, mainnet, optimism, polygon } from 'viem/chains'
import { generateSiweNonce } from 'viem/siwe'
import { env } from '../env'

/**
 * Sign-In with Ethereum, the way Sōba checks it. The message names the website
 * (its host), carries a one-time nonce, and is signed on whatever network the
 * wallet is on (no "switch network" prompt). Plain wallets are checked by
 * signature; smart wallets (Safe, Coinbase Smart Wallet) by asking their
 * contract on that chain (ERC-1271 / ERC-6492), which is why a client per chain.
 */

/** The host a sign-in message must name: the website people sign in on. */
export const SIWE_DOMAIN = new URL(env.WEB_ORIGIN).host

const CHAINS: Chain[] = [mainnet, base, polygon, arbitrum, optimism, bsc]
const RPC_TIMEOUT_MS = 8_000

const clients = new Map<number, PublicClient>()

function clientFor(chainId: number): PublicClient {
  // An unknown chain still verifies plain wallets (pure signature math); mainnet does that.
  const chain = CHAINS.find((c) => c.id === chainId) ?? mainnet
  let client = clients.get(chain.id)
  if (!client) {
    client = createPublicClient({
      chain,
      transport: http(undefined, { timeout: RPC_TIMEOUT_MS }),
    }) as PublicClient
    clients.set(chain.id, client)
  }
  return client
}

/** ERC-4361 nonce: alphanumeric, unguessable, used once. */
export async function siweNonce(): Promise<string> {
  return generateSiweNonce()
}

export async function verifyWalletMessage(args: {
  message: string
  signature: string
  address: string
  chainId: number
}): Promise<boolean> {
  try {
    return await clientFor(args.chainId).verifyMessage({
      address: args.address as `0x${string}`,
      message: args.message,
      signature: args.signature as `0x${string}`,
    })
  } catch {
    return false
  }
}

const ENS_TIMEOUT_MS = 3_000

/** A friendly name for a new wallet user: their ENS name if they have one, else 0x1234…abcd. */
export async function walletDisplayName(args: {
  walletAddress: string
}): Promise<{ name: string; avatar: string }> {
  const short = `${args.walletAddress.slice(0, 6)}…${args.walletAddress.slice(-4)}`
  try {
    const name = await Promise.race([
      clientFor(mainnet.id).getEnsName({ address: args.walletAddress as `0x${string}` }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ENS_TIMEOUT_MS)),
    ])
    return { name: name ?? short, avatar: '' }
  } catch {
    return { name: short, avatar: '' }
  }
}
