import type { Mode } from '@soba/core'
import { SignClient } from '@walletconnect/sign-client'
import type { SessionTypes } from '@walletconnect/types'
import { encodeFunctionData, erc20Abi, parseUnits, toHex } from 'viem'
import { env } from '../../env'
import { SealedKv } from '../kv'
import { caip, chainByKey, type WalletChain, walletChains } from './chains'

/**
 * Trust Wallet (and any WalletConnect wallet) through one WalletConnect client
 * held by the server. The website shows the pairing link once; after that a
 * tap on the glasses sends `eth_sendTransaction` straight to the phone's
 * wallet, where the person approves it. Session keys (never wallet keys) are
 * kept sealed in `wallet_kv` under the `wc` namespace.
 */

/** A send waits this long for the person to approve (WalletConnect's minimum). */
export const WC_REQUEST_EXPIRY_S = 300
const METHODS = ['eth_sendTransaction', 'personal_sign']
const EVENTS = ['accountsChanged', 'chainChanged']

type Client = Awaited<ReturnType<typeof SignClient.init>>

/** WalletConnect's storage contract, kept in Postgres (sealed). */
class SealedStorage {
  private readonly kv = new SealedKv('wc')
  async getKeys(): Promise<string[]> {
    return (await this.kv.entries()).map(([key]) => key)
  }
  async getEntries<T = unknown>(): Promise<[string, T][]> {
    return (await this.kv.entries()).map(([key, value]) => [key, JSON.parse(value) as T])
  }
  async getItem<T = unknown>(key: string): Promise<T | undefined> {
    const value = await this.kv.get(key)
    return value === null ? undefined : (JSON.parse(value) as T)
  }
  async setItem<T = unknown>(key: string, value: T): Promise<void> {
    await this.kv.set(key, JSON.stringify(value))
  }
  async removeItem(key: string): Promise<void> {
    await this.kv.remove(key)
  }
}

let client: Promise<Client> | null = null
const deletedListeners = new Set<(topic: string) => void>()

export function walletConnectEnabled(): boolean {
  return Boolean(env.REOWN_PROJECT_ID)
}

/** The one client for this process, started on first use. */
export function wcClient(): Promise<Client> {
  if (!env.REOWN_PROJECT_ID) return Promise.reject(new Error('WalletConnect isn’t set up on this server'))
  client ??= SignClient.init({
    projectId: env.REOWN_PROJECT_ID,
    metadata: {
      name: 'Sōba',
      description: 'Your trading session on Even G2 glasses. Every send is approved in your wallet.',
      url: env.WEB_ORIGIN,
      icons: [new URL('/apple-icon', env.WEB_ORIGIN).href],
    },
    storage: new SealedStorage(),
    logger: 'error',
  }).then((c) => {
    // The person ended the session in their wallet: the connection goes too.
    c.on('session_delete', ({ topic }) => {
      for (const listener of deletedListeners) listener(topic)
    })
    c.on('session_expire', ({ topic }) => {
      for (const listener of deletedListeners) listener(topic)
    })
    return c
  })
  return client
}

export function onWcSessionEnded(listener: (topic: string) => void): void {
  deletedListeners.add(listener)
}

export interface WcPairing {
  uri: string
  /** Resolves when the person approves in their wallet. */
  approval: () => Promise<SessionTypes.Struct>
}

/** Start pairing: the website shows `uri` as a QR (desktop) or opens it in the wallet (phone). */
export async function startWcPairing(mode: Mode): Promise<WcPairing> {
  const c = await wcClient()
  const chains = walletChains(mode).map(caip)
  const { uri, approval } = await c.connect({
    optionalNamespaces: { eip155: { chains, methods: METHODS, events: EVENTS } },
  })
  if (!uri) throw new Error('WalletConnect didn’t return a pairing link')
  return { uri, approval }
}

/** The account and the chains the wallet actually approved (it may refuse some). */
export function sessionAccount(
  session: SessionTypes.Struct,
): { address: `0x${string}`; chains: string[] } | null {
  const accounts = session.namespaces.eip155?.accounts ?? []
  const first = accounts[0]?.split(':')[2]
  if (!first) return null
  const chains = [...new Set(accounts.map((a) => a.split(':').slice(0, 2).join(':')))]
  return { address: first.toLowerCase() as `0x${string}`, chains }
}

export interface EvmSend {
  topic: string
  from: `0x${string}`
  to: `0x${string}`
  chainKey: string
  asset: string
  amount: number
  /** Token decimals, read on-chain by the caller for tokens. */
  decimals?: number
}

/** The transaction the wallet is asked to sign: a native transfer or an ERC-20 `transfer`. */
export function buildEvmTx(
  send: EvmSend,
  chain: WalletChain,
): { from: string; to: string; value?: string; data?: string } {
  if (send.asset === chain.native) {
    return { from: send.from, to: send.to, value: toHex(parseUnits(String(send.amount), 18)) }
  }
  const token = chain.tokens.find((t) => t.symbol === send.asset)
  if (!token || send.decimals === undefined) throw new Error(`${send.asset} isn’t available on ${chain.name}`)
  return {
    from: send.from,
    to: token.address,
    data: encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [send.to, parseUnits(String(send.amount), send.decimals)],
    }),
  }
}

/** Ask the wallet to send; resolves with the tx hash once the person approves. */
export async function wcSend(send: EvmSend): Promise<`0x${string}`> {
  const chain = chainByKey(send.chainKey)
  if (!chain) throw new Error('Unknown network')
  const c = await wcClient()
  const hash = await c.request<string>({
    topic: send.topic,
    chainId: caip(chain),
    request: { method: 'eth_sendTransaction', params: [buildEvmTx(send, chain)] },
    expiry: WC_REQUEST_EXPIRY_S,
  })
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error('The wallet didn’t return a transaction')
  return hash as `0x${string}`
}

/** A transaction built elsewhere (a swap router's calldata, an approval), passed through as is. */
export interface EvmTx {
  from: `0x${string}`
  to: `0x${string}`
  data: `0x${string}`
  /** Wei, as a bigint. */
  value: bigint
  /** A gas limit the builder suggested; the wallet estimates its own when absent. */
  gas?: bigint
}

/**
 * Ask the wallet to sign and send a prepared transaction on one chain;
 * resolves with its hash once the person approves. Callers check `to`
 * against their allow-list before this.
 */
export async function wcSendTx(input: {
  topic: string
  chain: WalletChain
  tx: EvmTx
}): Promise<`0x${string}`> {
  const c = await wcClient()
  const { tx } = input
  const hash = await c.request<string>({
    topic: input.topic,
    chainId: caip(input.chain),
    request: {
      method: 'eth_sendTransaction',
      params: [
        {
          from: tx.from,
          to: tx.to,
          data: tx.data,
          value: toHex(tx.value),
          ...(tx.gas ? { gas: toHex(tx.gas) } : {}),
        },
      ],
    },
    expiry: WC_REQUEST_EXPIRY_S,
  })
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error('The wallet didn’t return a transaction')
  return hash as `0x${string}`
}

export async function wcDisconnect(topic: string): Promise<void> {
  const c = await wcClient()
  await c.disconnect({ topic, reason: { code: 6000, message: 'Disconnected in Sōba' } }).catch(() => {})
}

/** Sessions last a week from their last extension: keep the live ones going. */
export async function extendSessions(topics: string[]): Promise<void> {
  if (!walletConnectEnabled() || topics.length === 0) return
  const c = await wcClient()
  const known = new Set(c.session.getAll().map((s) => s.topic))
  for (const topic of topics) {
    if (!known.has(topic)) continue
    await c.extend({ topic }).catch(() => {})
  }
}

/** Whether the client still knows a session (it ends when the wallet disconnects). */
export async function wcSessionAlive(topic: string): Promise<boolean> {
  const c = await wcClient()
  return c.session.getAll().some((s) => s.topic === topic)
}
