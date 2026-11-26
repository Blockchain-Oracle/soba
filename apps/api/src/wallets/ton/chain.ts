import type { Holding, Mode } from '@soba/core'
import { Address, beginCell, Cell, loadMessage, storeMessage } from '@ton/core'
import { env } from '../../env'
import { USER_AGENT } from '../../net/user-agent'
import { usdPrice } from '../prices'

/**
 * Reading TON: balances and transaction receipts from toncenter's v3 API.
 * Without a key toncenter answers about one request a second, so every call
 * goes through one queue, spaced out (a free TONCENTER_API_KEY lifts this).
 */
const TONCENTER: Record<Mode, string> = {
  live: 'https://toncenter.com/api/v3',
  test: 'https://testnet.toncenter.com/api/v3',
}
const EXPLORER: Record<Mode, string> = {
  live: 'https://tonviewer.com/transaction',
  test: 'https://testnet.tonviewer.com/transaction',
}
/** USD₮ on TON mainnet (Tether's jetton master). Testnet has no canonical USDT. */
const USDT_MASTER = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs'
const SPACING_MS = env.TONCENTER_API_KEY ? 120 : 1_100
const NANO = 1e9

let queue: Promise<unknown> = Promise.resolve()

/** One toncenter read, queued behind the others. */
export function toncenter<T>(mode: Mode, path: string): Promise<T> {
  const run = queue.then(async () => {
    const headers: Record<string, string> = { 'user-agent': USER_AGENT }
    if (env.TONCENTER_API_KEY) headers['x-api-key'] = env.TONCENTER_API_KEY
    try {
      const response = await fetch(`${TONCENTER[mode]}${path}`, {
        headers,
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) throw new Error(`toncenter answered ${response.status}`)
      return (await response.json()) as T
    } finally {
      await new Promise((r) => setTimeout(r, SPACING_MS))
    }
  })
  queue = run.catch(() => {})
  return run
}

/** What a TON wallet holds: TON itself, plus USD₮ on mainnet. */
export async function readTonBalances(address: string, mode: Mode): Promise<Holding[]> {
  const network = mode === 'test' ? 'TON testnet' : 'TON'
  const info = await toncenter<{ balance?: string }>(
    mode,
    `/walletInformation?address=${encodeURIComponent(address)}&use_v2=false`,
  )
  const holdings: Holding[] = []
  const ton = Number(info.balance ?? 0) / NANO
  const tonPrice = await usdPrice('TON')
  if (ton > 0) holdings.push({ asset: 'TON', amount: ton, valueUsd: ton * (tonPrice ?? 0), network })

  if (mode === 'live') {
    const jettons = await toncenter<{ jetton_wallets?: { balance: string; jetton: string }[] }>(
      mode,
      `/jetton/wallets?owner_address=${encodeURIComponent(address)}&limit=20`,
    )
    const usdt = Address.parse(USDT_MASTER)
    for (const wallet of jettons.jetton_wallets ?? []) {
      if (!Address.parse(wallet.jetton).equals(usdt)) continue
      const amount = Number(wallet.balance) / 1e6
      if (amount >= 0.01) holdings.push({ asset: 'USDT', amount, valueUsd: amount, network })
    }
  }
  return holdings.sort((a, b) => b.valueUsd - a.valueUsd)
}

/**
 * The hash a signed external message is known by once it lands (TEP-467):
 * the message with its source, import fee and state init cleared.
 */
export function normalizedMessageHash(bocBase64: string): string {
  const message = loadMessage(Cell.fromBase64(bocBase64).beginParse())
  if (message.info.type !== 'external-in') throw new Error('Not an external message')
  const normalized = {
    ...message,
    info: { ...message.info, src: undefined, importFee: 0n },
    init: null,
  }
  return beginCell()
    .store(storeMessage(normalized, { forceRef: true }))
    .endCell()
    .hash()
    .toString('hex')
}

/**
 * Wait for a send to land: look the message up until its transaction exists.
 * Returns the transaction hash (hex) and an explorer link, or null if it
 * hasn't landed within the wait (it may still: the wallet shows it).
 */
export async function waitForTonTx(
  bocBase64: string,
  mode: Mode,
  waitMs = 60_000,
): Promise<{ hash: string; url: string } | null> {
  const messageHash = normalizedMessageHash(bocBase64)
  const deadline = Date.now() + waitMs
  while (Date.now() < deadline) {
    const found = await toncenter<{ transactions?: { hash: string }[] }>(
      mode,
      `/transactionsByMessage?msg_hash=${messageHash}&direction=in`,
    ).catch(() => null)
    const tx = found?.transactions?.[0]
    if (tx) {
      const hex = Buffer.from(tx.hash, 'base64').toString('hex')
      return { hash: hex, url: `${EXPLORER[mode]}/${hex}` }
    }
    await new Promise((r) => setTimeout(r, 4_000))
  }
  return null
}

/** Whether a string is a TON address (raw or friendly), and its canonical raw form. */
export function parseTonAddress(text: string): string | null {
  try {
    return Address.parse(text.trim()).toRawString()
  } catch {
    return null
  }
}
