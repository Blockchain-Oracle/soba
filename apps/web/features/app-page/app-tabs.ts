import { type PortfolioConnection, PROVIDER, VENUES, type VenueId } from '@soba/core'

export type AppTab =
  | 'positions'
  | 'bets'
  | 'coins'
  | 'orders'
  | 'wallet'
  | 'earn'
  | 'claim'
  | 'history'
  | 'settings'

export const TAB_LABEL: Record<AppTab, string> = {
  positions: 'Positions',
  bets: 'Bets',
  coins: 'Coins',
  orders: 'Orders',
  wallet: 'Wallet',
  earn: 'Earn',
  claim: 'Claim',
  history: 'History',
  settings: 'Settings',
}

/**
 * An app page's tabs (rule 3: one home per app), from what the app can do in
 * the capability graph (`packages/core/src/graph.ts`). Perps apps lead with
 * positions; Polymarket with bets (Claim appears when a bet has won); wallets
 * and Coinbase with coins, where spot, swap, send and receive live. An app
 * that can earn has Earn (in Practice it says why not). Every app ends with
 * its history and its own settings.
 */
export function tabsFor(venue: VenueId, connection?: PortfolioConnection): AppTab[] {
  const kind = VENUES[venue].kind
  const can = PROVIDER[venue].actions
  const earn: AppTab[] = can.includes('earn') ? ['earn'] : []
  if (venue === 'coinbase' || kind === 'wallet') return ['coins', ...earn, 'history', 'settings']
  if (kind === 'prediction') {
    const won = (connection?.predictions ?? []).some((p) => p.redeemable)
    return ['bets', 'orders', ...(won ? (['claim'] as AppTab[]) : []), 'history', 'settings']
  }
  return ['positions', 'orders', 'wallet', ...earn, 'history', 'settings']
}

/** The count a tab shows, when counting means something. */
export function countFor(tab: AppTab, c: PortfolioConnection | undefined): number | undefined {
  if (!c) return undefined
  if (tab === 'positions') return c.positions.length
  if (tab === 'bets') return c.predictions.length
  if (tab === 'orders') return c.orders?.length ?? 0
  if (tab === 'coins') return c.holdings?.length ?? 0
  if (tab === 'claim') return c.predictions.filter((p) => p.redeemable).length
  return undefined
}
