import { type PortfolioConnection, VENUES, type VenueId } from '@soba/core'

export type AppTab = 'positions' | 'bets' | 'coins' | 'orders' | 'wallet' | 'history' | 'settings'

export const TAB_LABEL: Record<AppTab, string> = {
  positions: 'Positions',
  bets: 'Bets',
  coins: 'Coins',
  orders: 'Orders',
  wallet: 'Wallet',
  history: 'History',
  settings: 'Settings',
}

/**
 * An app page's tabs, by what the app is (rule 3: one home per app). Perps
 * apps lead with positions; Polymarket with bets; wallets and Coinbase with
 * coins (spot, swap, send and receive live there). Every app ends with its
 * history and its own settings.
 */
export function tabsFor(venue: VenueId): AppTab[] {
  const kind = VENUES[venue].kind
  if (venue === 'coinbase' || kind === 'wallet') return ['coins', 'history', 'settings']
  if (kind === 'prediction') return ['bets', 'orders', 'history', 'settings']
  return ['positions', 'orders', 'wallet', 'history', 'settings']
}

/** The count a tab shows, when counting means something. */
export function countFor(tab: AppTab, c: PortfolioConnection | undefined): number | undefined {
  if (!c) return undefined
  if (tab === 'positions') return c.positions.length
  if (tab === 'bets') return c.predictions.length
  if (tab === 'orders') return c.orders?.length ?? 0
  if (tab === 'coins') return c.holdings?.length ?? 0
  return undefined
}
