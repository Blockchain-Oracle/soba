import { createPublicClient, createWalletClient, erc20Abi, fallback, type Hex, http } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { chainByKey, type WalletChain } from '../wallets/evm/chains'

/**
 * The Sōba demo wallet's EVM side: a key Sōba holds for a demo account, so
 * its sends are signed here instead of in a wallet app. Testnets only: every
 * call refuses a chain that isn't one of the wallet code's test chains.
 */

/** The testnet the demo wallet lives on (cheap gas, and Sōba's own test ETH is there). */
export const DEMO_EVM_CHAIN = 'arbitrum-sepolia'

const TESTNETS = new Set(['sepolia', 'base-sepolia', 'arbitrum-sepolia', 'amoy', 'bnb-testnet'])

function testChain(key: string): WalletChain {
  const chain = chainByKey(key)
  if (!chain || !TESTNETS.has(key) || !chain.chain.testnet)
    throw new Error(`${key} isn't a test network: the demo wallet signs on testnets only`)
  return chain
}

const transport = (chain: WalletChain) => fallback(chain.rpcs.map((url) => http(url, { timeout: 15_000 })))

export function newEvmKey(): { privateKey: Hex; address: `0x${string}` } {
  const privateKey = generatePrivateKey()
  return { privateKey, address: privateKeyToAccount(privateKey).address }
}

export function evmAddressOf(privateKey: Hex): `0x${string}` {
  return privateKeyToAccount(privateKey).address
}

export type EvmAmount = { native: bigint } | { token: `0x${string}`; units: bigint }

/** Sign and broadcast one transfer; resolves with its hash once the node accepted it. */
export async function evmTransfer(input: {
  privateKey: Hex
  chainKey: string
  to: `0x${string}`
  amount: EvmAmount
}): Promise<Hex> {
  const chain = testChain(input.chainKey)
  const wallet = createWalletClient({
    account: privateKeyToAccount(input.privateKey),
    chain: chain.chain,
    transport: transport(chain),
  })
  if ('native' in input.amount) return wallet.sendTransaction({ to: input.to, value: input.amount.native })
  return wallet.writeContract({
    address: input.amount.token,
    abi: erc20Abi,
    functionName: 'transfer',
    args: [input.to, input.amount.units],
  })
}

/** Sign and broadcast a built transaction (a swap's approval or the swap itself). */
export async function evmSendTx(input: {
  privateKey: Hex
  chainKey: string
  tx: { to: `0x${string}`; data: `0x${string}`; value: bigint; gas?: bigint }
}): Promise<Hex> {
  const chain = testChain(input.chainKey)
  const wallet = createWalletClient({
    account: privateKeyToAccount(input.privateKey),
    chain: chain.chain,
    transport: transport(chain),
  })
  return wallet.sendTransaction({
    to: input.tx.to,
    data: input.tx.data,
    value: input.tx.value,
    ...(input.tx.gas ? { gas: input.tx.gas } : {}),
  })
}

/** Wait for a transfer to land: 'success', 'reverted', or null when it hasn't within the wait. */
export async function evmSettled(chainKey: string, hash: Hex, timeoutMs = 60_000) {
  const chain = testChain(chainKey)
  const client = createPublicClient({ chain: chain.chain, transport: transport(chain) })
  try {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: timeoutMs })
    return receipt.status
  } catch {
    return null
  }
}

/** The native balance in wei. */
export async function evmBalance(chainKey: string, address: `0x${string}`): Promise<bigint> {
  const chain = testChain(chainKey)
  return createPublicClient({ chain: chain.chain, transport: transport(chain) }).getBalance({ address })
}

/** The chain's explorer page for a transaction. */
export function evmTxUrl(chainKey: string, hash: Hex): string | null {
  const base = chainByKey(chainKey)?.chain.blockExplorers?.default.url
  return base ? `${base.replace(/\/$/, '')}/tx/${hash}` : null
}
