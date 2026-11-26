import type { BetDeposit, BetDepositAsset } from '@soba/core'
import { z } from 'zod'
import { env } from '../../env'

/**
 * Funding a Polymarket wallet (plan R4-4): Polymarket's Bridge gives each
 * wallet its own deposit addresses (one per chain family). Whatever arrives
 * there is bridged and swapped to pUSD on Polygon and credited to the wallet.
 * Nothing moves from Sōba; it only shows where to send.
 */

const BRIDGE = 'https://bridge.polymarket.com'
const TIMEOUT_MS = 10_000
/** The coins worth offering (stablecoins first, then the big three); the Bridge takes many more. */
const OFFERED = ['USDC', 'USDT', 'USDC.e', 'pUSD', 'ETH', 'SOL', 'BTC']
const ASSETS_TTL_MS = 60 * 60 * 1000

const AddressesSchema = z.object({
  address: z.object({
    evm: z.string().optional(),
    svm: z.string().optional(),
    btc: z.string().optional(),
    tron: z.string().optional(),
  }),
})

const AssetsSchema = z.object({
  supportedAssets: z.array(
    z.object({
      chainId: z.coerce.string(),
      chainName: z.string(),
      token: z.object({ symbol: z.string() }),
      minCheckoutUsd: z.coerce.number().optional(),
    }),
  ),
})

/** Which of the wallet's addresses a chain sends to; null for chains Sōba doesn't offer. */
function kindOf(chainName: string): BetDepositAsset['kind'] | null {
  if (chainName === 'Solana') return 'svm'
  if (chainName === 'Bitcoin') return 'btc'
  if (chainName === 'Tron') return 'tron'
  // Lightning, Hypercore and Robinhood Lighter aren't plain addresses a wallet sends to.
  if (/Lightning|Hypercore|Lighter/.test(chainName)) return null
  return 'evm'
}

/** A wallet's bridge addresses never change: one read per wallet per server run. */
const addresses = new Map<string, Promise<BetDeposit['addresses']>>()

function readAddresses(wallet: string): Promise<BetDeposit['addresses']> {
  const key = wallet.toLowerCase()
  let found = addresses.get(key)
  if (!found) {
    const code = env.POLYMARKET_BUILDER_CODE
    found = fetch(`${BRIDGE}/deposit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Lets the bridge trace a stuck transfer back to Sōba.
        ...(code && /^0x[a-fA-F0-9]{64}$/.test(code) ? { 'X-Builder-Code': code } : {}),
      },
      body: JSON.stringify({ address: wallet }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).then(async (response) => {
      if (!response.ok) throw new Error(`Polymarket's bridge answered ${response.status}`)
      return AddressesSchema.parse(await response.json()).address
    })
    found.catch(() => addresses.delete(key))
    addresses.set(key, found)
  }
  return found
}

let assets: { at: number; value: Promise<BetDepositAsset[]> } | null = null

function readAssets(): Promise<BetDepositAsset[]> {
  if (assets && Date.now() - assets.at < ASSETS_TTL_MS) return assets.value
  const value = fetch(`${BRIDGE}/supported-assets`, { signal: AbortSignal.timeout(TIMEOUT_MS) }).then(
    async (response) => {
      if (!response.ok) throw new Error(`Polymarket's bridge answered ${response.status}`)
      const seen = new Set<string>()
      return AssetsSchema.parse(await response.json())
        .supportedAssets.flatMap((a): BetDepositAsset[] => {
          const kind = kindOf(a.chainName)
          const symbol = a.token.symbol
          const key = `${a.chainId}:${symbol}`
          if (!kind || !OFFERED.includes(symbol) || seen.has(key)) return []
          seen.add(key)
          return [{ chain: a.chainName, chainId: a.chainId, symbol, kind, minUsd: a.minCheckoutUsd ?? null }]
        })
        .sort((x, y) => OFFERED.indexOf(x.symbol) - OFFERED.indexOf(y.symbol))
    },
  )
  value.catch(() => {
    assets = null
  })
  assets = { at: Date.now(), value }
  return value
}

/** Where to send money for this Polymarket wallet, and which coins on which chains count. */
export async function polymarketDeposit(wallet: string): Promise<BetDeposit> {
  const [found, offered] = await Promise.all([readAddresses(wallet), readAssets()])
  return { wallet, addresses: found, assets: offered.filter((a) => Boolean(found[a.kind])) }
}
