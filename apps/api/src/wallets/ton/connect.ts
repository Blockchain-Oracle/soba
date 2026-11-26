import type { Mode } from '@soba/core'
import { beginCell } from '@ton/core'
import TonConnect, {
  CHAIN,
  type IStorage,
  isWalletInfoRemote,
  TonConnectError,
  toUserFriendlyAddress,
  type WalletInfoRemote,
} from '@tonconnect/sdk'
import { env } from '../../env'
import { SealedKv } from '../kv'

/**
 * Gram Wallet (and any TON wallet) through TON Connect, with the session held
 * by the server: one connector per connection, its dApp session keys sealed in
 * `wallet_kv` under `ton:<connectionId>`. The website shows the connect link
 * once; afterwards a tap on the glasses reaches the wallet over the TON Connect
 * bridge and the person approves there. Sōba never holds a wallet key.
 */

/** A send waits this long for approval; wallets refuse it afterwards. */
export const TON_SEND_WINDOW_S = 300
/** TON wallets offered for connecting, Gram first (names from the TON Connect wallets list). */
export const TON_WALLET_APPS = ['gramwallet', 'tonkeeper', 'telegram-wallet', 'mytonwallet'] as const
export type TonWalletApp = (typeof TON_WALLET_APPS)[number]

const NANO = 1_000_000_000

/** TON Connect's storage contract, kept in Postgres (sealed). */
class SealedStorage implements IStorage {
  constructor(private readonly kv: SealedKv) {}
  setItem(key: string, value: string): Promise<void> {
    return this.kv.set(key, value)
  }
  getItem(key: string): Promise<string | null> {
    return this.kv.get(key)
  }
  removeItem(key: string): Promise<void> {
    return this.kv.remove(key)
  }
}

/**
 * The wallet couldn't load or read Sōba's manifest. The library tells our
 * status listener, then also re-throws these two from its bridge listener (a
 * browser shows that in the console; in Node nothing awaits it), so the
 * process must not treat them as fatal. They aren't exported, hence the name.
 */
export function isTonManifestError(error: unknown): boolean {
  return (
    error instanceof TonConnectError &&
    (error.name === 'ManifestContentErrorError' || error.name === 'ManifestNotFoundError')
  )
}

export function tonNamespace(connectionId: string): string {
  return `ton:${connectionId}`
}

/** Where wallets read Sōba's name and icon (served by the website). */
function manifestUrl(): string {
  return env.TONCONNECT_MANIFEST_URL ?? `${env.WEB_ORIGIN}/tonconnect-manifest.json`
}

const connectors = new Map<string, TonConnect>()

function connectorFor(connectionId: string): TonConnect {
  let connector = connectors.get(connectionId)
  if (!connector) {
    connector = new TonConnect({
      manifestUrl: manifestUrl(),
      storage: new SealedStorage(new SealedKv(tonNamespace(connectionId))),
      analytics: { mode: 'off' },
    })
    connectors.set(connectionId, connector)
  }
  return connector
}

let walletList: Promise<WalletInfoRemote[]> | null = null

/** The TON wallets Sōba offers, in TON_WALLET_APPS order (from the public wallets list). */
export function tonWallets(): Promise<WalletInfoRemote[]> {
  walletList ??= TonConnect.getWallets()
    .then((all) =>
      TON_WALLET_APPS.flatMap((app) => all.filter(isWalletInfoRemote).filter((w) => w.appName === app)),
    )
    .catch((error) => {
      walletList = null
      throw error
    })
  return walletList
}

export interface TonConnected {
  /** Raw `0:<hex>` address. */
  address: string
  walletApp: string
}

/**
 * Start connecting: returns the wallet's link (shown as a QR on desktop, a
 * button on phones) and a promise that settles when the person approves.
 */
export async function startTonPairing(
  connectionId: string,
  mode: Mode,
  app: TonWalletApp,
): Promise<{ link: string; connected: Promise<TonConnected> }> {
  const wallet = (await tonWallets()).find((w) => w.appName === app)
  if (!wallet) throw new Error('That wallet isn’t available right now')
  const connector = connectorFor(connectionId)
  connector.setConnectionNetwork(mode === 'test' ? CHAIN.TESTNET : CHAIN.MAINNET)
  const connected = new Promise<TonConnected>((resolve, reject) => {
    const stop = connector.onStatusChange(
      (w) => {
        if (!w) return
        stop()
        resolve({ address: w.account.address, walletApp: w.device.appName })
      },
      (error) => {
        stop()
        reject(error)
      },
    )
  })
  const link = connector.connect({ bridgeUrl: wallet.bridgeUrl, universalLink: wallet.universalLink })
  return { link, connected }
}

/** After a restart: pick the stored session back up (it reopens the bridge stream). */
export async function restoreTon(connectionId: string): Promise<boolean> {
  const connector = connectorFor(connectionId)
  await connector.restoreConnection().catch(() => {})
  return connector.connected
}

/** The friendly form people see ("UQ…"; testnet addresses are marked as such). */
export function friendlyTon(raw: string, mode: Mode): string {
  return toUserFriendlyAddress(raw, mode === 'test')
}

/** A text comment payload (opcode 0 + text), base64 BOC. */
export function commentPayload(text: string): string {
  return beginCell().storeUint(0, 32).storeStringTail(text).endCell().toBoc().toString('base64')
}

/** Ask the wallet to send `amount` TON; resolves with the signed message (BOC) once approved. */
export async function tonSend(input: {
  connectionId: string
  mode: Mode
  to: string
  amount: number
  comment: string
}): Promise<string> {
  const connector = connectorFor(input.connectionId)
  if (!connector.connected) await connector.restoreConnection()
  if (!connector.connected) throw new Error('The wallet isn’t connected any more. Reconnect it in Apps.')
  const nano = BigInt(Math.round(input.amount * NANO))
  const { boc } = await connector.sendTransaction(
    {
      validUntil: Math.floor(Date.now() / 1000) + TON_SEND_WINDOW_S,
      network: input.mode === 'test' ? CHAIN.TESTNET : CHAIN.MAINNET,
      messages: [{ address: input.to, amount: nano.toString(), payload: commentPayload(input.comment) }],
    },
    { signal: AbortSignal.timeout((TON_SEND_WINDOW_S + 30) * 1000) },
  )
  return boc
}

/** One message of a TON transaction: base64 BoCs, as TON Connect takes them. */
export interface TonMessage {
  address: string
  /** Nanotons, as a decimal string. */
  amount: string
  payload?: string
  stateInit?: string
}

/** How many messages the connected wallet can sign in one transaction (v4 wallets: 4). */
function maxMessagesOf(connector: TonConnect): number {
  const features = connector.wallet?.device.features ?? []
  for (const feature of features) {
    if (typeof feature === 'object' && feature.name === 'SendTransaction') return feature.maxMessages
  }
  return 4
}

/**
 * Ask the wallet to sign one transaction of several messages (a swap built by
 * STON.fi): every message, in order, with its state init, or nothing. A wallet
 * that can't carry them all is refused here rather than sent a partial swap.
 */
export async function tonSendMessages(input: {
  connectionId: string
  mode: Mode
  messages: TonMessage[]
}): Promise<string> {
  const connector = connectorFor(input.connectionId)
  if (!connector.connected) await connector.restoreConnection()
  if (!connector.connected) throw new Error('The wallet isn’t connected any more. Reconnect it in Apps.')
  if (input.messages.length === 0) throw new Error('Nothing to send')
  if (input.messages.length > maxMessagesOf(connector))
    throw new Error('This wallet can’t sign the whole swap at once')
  const { boc } = await connector.sendTransaction(
    {
      validUntil: Math.floor(Date.now() / 1000) + TON_SEND_WINDOW_S,
      network: input.mode === 'test' ? CHAIN.TESTNET : CHAIN.MAINNET,
      messages: input.messages,
    },
    { signal: AbortSignal.timeout((TON_SEND_WINDOW_S + 30) * 1000) },
  )
  return boc
}

/** The connected wallet's own address (raw `0:<hex>`), or null when it isn't connected. */
export async function tonWalletAddress(connectionId: string): Promise<string | null> {
  const connector = connectorFor(connectionId)
  if (!connector.connected) await connector.restoreConnection().catch(() => {})
  return connector.wallet?.account.address ?? null
}

export async function tonDisconnect(connectionId: string): Promise<void> {
  const connector = connectorFor(connectionId)
  if (connector.connected) await connector.disconnect().catch(() => {})
  connectors.delete(connectionId)
  await new SealedKv(tonNamespace(connectionId)).clear()
}
