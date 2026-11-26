import type { Mode } from './card'
import type { EarnProduct } from './earn'
import type { PortfolioConnection } from './portfolio'
import { VENUES, type VenueId } from './venues'

/**
 * Everything held, merged by asset across apps (plan R4-5, Portfolio): one
 * USDC row is Hyperliquid's margin plus Binance's and a wallet's USDC. Each
 * app's own total splits into parts (its coins, its bets, and its futures
 * account, which is whatever the coins and bets don't cover), so the merged
 * rows always add back up to each app's total.
 */

/** What a part of an app's value is. */
export type HoldingType = 'spot' | 'futures' | 'bets' | 'wallet' | 'earn'

export const HOLDING_TYPE_LABEL: Record<HoldingType, string> = {
  spot: 'Spot',
  futures: 'Futures',
  bets: 'Bets',
  wallet: 'Wallets',
  earn: 'Earning',
}

export interface AssetPart {
  /** The merged row it belongs to ("USDC", "ETH", BETS_ASSET). */
  asset: string
  connectionId: string
  venue: VenueId
  mode: Mode
  type: HoldingType
  /** "Base", "TON" for wallet coins on a chain. */
  network?: string
  /** In the asset's own unit; null for a futures account or bets (value only). */
  amount: number | null
  valueUsd: number
  /** Earn parts: the product it's in ("HYPE staking", "Aave"). */
  label?: string
}

export interface MergedAsset {
  /** "USDC", "ETH", or BETS_ASSET for an app's prediction bets. */
  asset: string
  /** Summed where every part has an amount, else null. */
  amount: number | null
  valueUsd: number
  /** Of everything held, 0–1. */
  share: number
  parts: AssetPart[]
}

export interface Merged {
  totalUsd: number
  assets: MergedAsset[]
  /** Value by app (each app's own total) and by type, largest first. */
  byApp: { connectionId: string; venue: VenueId; mode: Mode; valueUsd: number; share: number }[]
  byType: { type: HoldingType; valueUsd: number; share: number }[]
  /**
   * Apps whose coins come to more than their own total, beyond what an open
   * futures loss explains (an exchange that counts a balance twice): by how
   * much. Their rows then add to the coins, not the total.
   */
  over: { connectionId: string; venue: VenueId; byUsd: number }[]
}

/** A coin's USD price now and its 24-hour change (a fraction: 0.05 is +5%). */
export interface AssetQuote {
  price: number
  change24h: number | null
}

/** Prediction bets merge into one row per portfolio (each bet stays a part). */
export const BETS_ASSET = 'Bets'

/** Less than this is rounding, not a holding. */
const DUST_USD = 0.01

/** One name per asset: TON's "USD₮" is USDT. */
const ALIASES: Record<string, string> = { 'USD₮': 'USDT', USDT0: 'USDT' }
export const assetKey = (symbol: string) => ALIASES[symbol] ?? symbol.toUpperCase()

/** The coin a futures account is kept in (Hyperliquid's USDC margin, an exchange's USDT). */
function marginCoin(venue: VenueId): string {
  return VENUES[venue].kind === 'exchange' ? 'USDT' : 'USDC'
}

/**
 * `earn`: Earn products (plan R4-6). What sits in them (staked HYPE, HLP,
 * tsTON, aTokens, savings) is in no app's own total, so it joins as its own
 * type on top: an app's slice then includes what it earns on.
 */
export function mergeHoldings(connections: PortfolioConnection[], earn: EarnProduct[] = []): Merged {
  const parts: AssetPart[] = []
  const over: Merged['over'] = []
  const byApp: Merged['byApp'] = []
  for (const c of connections) {
    const base = { connectionId: c.connectionId, venue: c.venue, mode: c.mode }
    const wallet = VENUES[c.venue].kind === 'wallet'
    const coins = c.holdings.filter((h) => h.valueUsd > DUST_USD)
    for (const h of coins) {
      parts.push({
        ...base,
        asset: assetKey(h.asset),
        type: wallet ? 'wallet' : 'spot',
        ...(h.network ? { network: h.network } : {}),
        amount: h.amount,
        valueUsd: h.valueUsd,
      })
    }
    const bets = c.predictions.reduce((sum, p) => sum + p.valueUsd, 0)
    if (bets > DUST_USD)
      parts.push({ ...base, asset: BETS_ASSET, type: 'bets', amount: null, valueUsd: bets })
    const coinsUsd = coins.reduce((sum, h) => sum + h.valueUsd, 0)
    const total = c.valueUsd ?? coinsUsd + bets
    // Whatever the coins and bets don't cover is the futures account: margin plus open PnL.
    // Below zero, it's an open loss on margin kept in the spot coin (Hyperliquid's unified
    // account), as long as that coin is there to cover it; otherwise the app counts twice.
    const rest = total - coinsUsd - bets
    const margin = marginCoin(c.venue)
    const marginHeld = coins
      .filter((h) => assetKey(h.asset) === margin)
      .reduce((sum, h) => sum + h.valueUsd, 0)
    const futures = rest > DUST_USD || (rest < -DUST_USD && marginHeld >= -rest)
    if (futures) parts.push({ ...base, asset: margin, type: 'futures', amount: null, valueUsd: rest })
    else if (rest < -DUST_USD) over.push({ connectionId: c.connectionId, venue: c.venue, byUsd: -rest })
    const value = futures || rest >= -DUST_USD ? total : coinsUsd + bets
    if (value > DUST_USD) byApp.push({ ...base, valueUsd: value, share: 0 })
  }

  for (const p of earn) {
    const pos = p.position
    if (!pos || pos.valueUsd <= DUST_USD) continue
    parts.push({
      asset: assetKey(p.asset),
      connectionId: p.connectionId,
      venue: p.venue,
      mode: p.mode,
      type: 'earn',
      ...(p.network ? { network: p.network } : {}),
      amount: pos.amount,
      valueUsd: pos.valueUsd,
      label: p.name,
    })
    const app = byApp.find((a) => a.connectionId === p.connectionId)
    if (app) app.valueUsd += pos.valueUsd
    else
      byApp.push({
        connectionId: p.connectionId,
        venue: p.venue,
        mode: p.mode,
        valueUsd: pos.valueUsd,
        share: 0,
      })
  }

  const totalUsd = parts.reduce((sum, p) => sum + p.valueUsd, 0)
  const share = (v: number) => (totalUsd > 0 ? v / totalUsd : 0)
  const byAsset = new Map<string, AssetPart[]>()
  for (const p of parts) byAsset.set(p.asset, [...(byAsset.get(p.asset) ?? []), p])
  const assets = [...byAsset.entries()]
    .map(([asset, list]): MergedAsset => {
      const valueUsd = list.reduce((sum, p) => sum + p.valueUsd, 0)
      const counted = list.filter((p) => p.amount !== null)
      return {
        asset,
        amount: counted.length === list.length ? counted.reduce((sum, p) => sum + (p.amount ?? 0), 0) : null,
        valueUsd,
        share: share(valueUsd),
        parts: [...list].sort((a, b) => b.valueUsd - a.valueUsd),
      }
    })
    .sort((a, b) => b.valueUsd - a.valueUsd)

  const types = new Map<HoldingType, number>()
  for (const p of parts) types.set(p.type, (types.get(p.type) ?? 0) + p.valueUsd)
  return {
    totalUsd,
    assets,
    byApp: byApp.map((a) => ({ ...a, share: share(a.valueUsd) })).sort((a, b) => b.valueUsd - a.valueUsd),
    byType: [...types.entries()]
      .map(([type, valueUsd]) => ({ type, valueUsd, share: share(valueUsd) }))
      .sort((a, b) => b.valueUsd - a.valueUsd),
    over,
  }
}
