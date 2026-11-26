import { type Holding, type PortfolioConnection, type SpotNetwork, VENUES } from '@soba/core'

/** A login that can swap here: it has spot (coins, the quote coin). */
export type SpotConnection = PortfolioConnection & { spot: NonNullable<PortfolioConnection['spot']> }

export type SwapDirection = 'buy' | 'sell'

/**
 * What the swap page works on: one login and, for a wallet, one of its
 * networks. Every part of the page reads its coins, quote coin and holdings
 * from here, so a wallet's Sepolia view never shows its Base balances.
 */
export interface SwapVenue {
  conn: SpotConnection
  /** A wallet (Trust, Gram): swaps approved in the wallet, Send and Receive instead of Move and Deposit. */
  wallet: boolean
  /** The wallet network in view; null for exchanges and Hyperliquid. */
  network: SpotNetwork | null
  quote: string
  /** The coins that swap against the quote coin here. */
  coins: string[]
  /** Holdings on this venue (a wallet: on this network only). */
  holdings: Holding[]
  /** Why swaps are off here, in two lines, or null. */
  off: string[] | null
  /** Where this login's numbers come from, for the price line ("Hyperliquid spot", "Uniswap on Sepolia"). */
  source: string
}

export function swapVenue(conn: SpotConnection, networkKey: string | null): SwapVenue {
  const wallet = VENUES[conn.venue].kind === 'wallet'
  const networks = conn.spot.networks ?? []
  const network = wallet ? (networks.find((n) => n.key === networkKey) ?? networks[0] ?? null) : null
  const quote = network?.quote ?? conn.spot.quote
  const coins = (network?.coins ?? conn.spot.coins).filter((c) => c !== quote)
  const holdings = network ? conn.holdings.filter((h) => h.network === network.name) : conn.holdings
  const source = !wallet
    ? `${VENUES[conn.venue].name} spot`
    : network?.key === 'ton'
      ? 'STON.fi Omniston on TON'
      : `Uniswap on ${network?.name ?? 'EVM'}`
  return { conn, wallet, network, quote, coins, holdings, off: conn.spot.off ?? null, source }
}

/**
 * Hyperliquid's spot tickers for bridged coins (Unit's UBTC, UETH, USOL) have
 * no icon of their own on its CDN: they show the coin they stand for.
 */
const ICON_OF: Record<string, string> = { UBTC: 'BTC', UETH: 'ETH', USOL: 'SOL', UFART: 'FARTCOIN' }
export const iconOf = (coin: string) => ICON_OF[coin] ?? coin

const NAME_OF: Record<string, string> = {
  HYPE: 'Hyperliquid',
  UBTC: 'Bitcoin',
  UETH: 'Ether',
  USOL: 'Solana',
  PURR: 'Purr',
  BTC: 'Bitcoin',
  ETH: 'Ether',
  SOL: 'Solana',
  XRP: 'XRP',
  DOGE: 'Dogecoin',
  BNB: 'BNB',
  USDC: 'USD Coin',
  USDT: 'Tether',
}
export const nameOf = (coin: string) => NAME_OF[coin] ?? coin

/** Coin amounts: more decimals the smaller they are, never a wall of digits. */
export const qty = (n: number) =>
  n.toLocaleString('en-US', { maximumFractionDigits: n >= 1_000 ? 2 : n >= 1 ? 4 : 6 })

export const dollars = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** What the perps side is called where the swap happens. */
export const perpsName = (conn: SpotConnection) => (conn.venue === 'hyperliquid' ? 'Perps' : 'Futures')

/**
 * What someone types into an amount box, kept as plain digits with grouping
 * shown: "1600.5" reads "1,600.5". Returns null for anything that isn't a
 * number, so the box ignores it.
 */
export function readAmount(typed: string, decimals = 8): string | null {
  const raw = typed.replace(/,/g, '').replace(/^0+(?=\d)/, '')
  if (!new RegExp(`^\\d*\\.?\\d{0,${decimals}}$`).test(raw)) return null
  return raw
}

export function showAmount(raw: string): string {
  if (!raw) return ''
  const [whole = '', fraction] = raw.split('.')
  const grouped = whole ? Number(whole).toLocaleString('en-US') : '0'
  return fraction === undefined ? grouped : `${grouped}.${fraction}`
}

/** Big numbers step down a size so they never run under the coin button. */
export function amountSize(text: string): string {
  if (text.length > 13) return 'text-xl'
  if (text.length > 10) return 'text-2xl'
  if (text.length > 7) return 'text-3xl'
  return 'text-4xl'
}
