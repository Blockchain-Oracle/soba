import {
  Activity,
  ArrowLeftRight,
  ChartCandlestick,
  ChartLine,
  Glasses,
  LayoutDashboard,
  LayoutGrid,
  type LucideIcon,
  Percent,
  PieChart,
  Send,
  Settings,
  Zap,
} from 'lucide-react'
import { DEFAULT_TRADE_COIN, ROUTES, tradeRoute } from '@/lib/routes'

/**
 * Every destination in the signed-in app, in one place: the sidebar, the
 * phone's tab bar and "More" sheet, and the command menu all read this, so a
 * page is never reachable from one and missing from another. Pages join as
 * their stage ships (Portfolio, Markets, Trade, Swap, Earn), never before.
 */
export interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  /** Words the command menu also matches ("home" finds Overview). */
  keywords?: string[]
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Main',
    items: [
      {
        href: ROUTES.app,
        label: 'Overview',
        icon: LayoutDashboard,
        keywords: ['home', 'dashboard'],
      },
      {
        href: ROUTES.portfolio,
        label: 'Portfolio',
        icon: PieChart,
        keywords: ['holdings', 'allocation', 'assets', 'balances', 'coins', 'movers'],
      },
      {
        href: ROUTES.markets,
        label: 'Markets',
        icon: ChartLine,
        keywords: [
          'coins',
          'perps',
          'prices',
          'funding',
          'volume',
          'bets',
          'polymarket',
          'predictions',
          'odds',
        ],
      },
      {
        href: tradeRoute(DEFAULT_TRADE_COIN),
        label: 'Trade',
        icon: ChartCandlestick,
        keywords: ['long', 'short', 'buy', 'sell', 'order', 'leverage', 'limit', 'twap'],
      },
      {
        href: ROUTES.swap,
        label: 'Swap',
        icon: ArrowLeftRight,
        keywords: ['spot', 'convert', 'move', 'transfer', 'deposit', 'receive', 'usdc', 'usdt'],
      },
      {
        href: ROUTES.activity,
        label: 'Activity',
        icon: Activity,
        keywords: ['history', 'trades', 'receipts'],
      },
    ],
  },
  {
    label: 'Earn & automate',
    items: [
      {
        href: ROUTES.earn,
        label: 'Earn',
        icon: Percent,
        keywords: [
          'stake',
          'staking',
          'yield',
          'apy',
          'savings',
          'hlp',
          'vault',
          'aave',
          'lido',
          'tonstakers',
        ],
      },
      {
        href: ROUTES.shortcuts,
        label: 'Shortcuts',
        icon: Zap,
        keywords: ['alerts', 'rules', 'automation', 'watchlist', 'price alert', 'mute', 'when then'],
      },
      { href: ROUTES.telegram, label: 'Telegram', icon: Send, keywords: ['calls', 'bot', 'signals'] },
    ],
  },
  {
    label: 'Setup',
    items: [
      {
        href: ROUTES.apps,
        label: 'Apps',
        icon: LayoutGrid,
        keywords: ['connect', 'exchange', 'wallet', 'keys'],
      },
      { href: ROUTES.glasses, label: 'Glasses', icon: Glasses, keywords: ['g2', 'lens', 'link', 'voice'] },
    ],
  },
]

export const SETTINGS_ITEM: NavItem = {
  href: ROUTES.settings,
  label: 'Settings',
  icon: Settings,
  keywords: ['account', 'theme', 'sign out', 'limits'],
}

export const ALL_NAV: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM]

/** The phone's tab bar: Overview, Markets, (Ask), Trade; everything else is under More. */
export const TAB_BAR: NavItem[] = [ROUTES.app, ROUTES.markets, tradeRoute(DEFAULT_TRADE_COIN)].map(
  (href) => ALL_NAV.find((item) => item.href === href)!,
)

export function isActive(pathname: string, href: string): boolean {
  if (href === ROUTES.app) return pathname === href
  // Trade stays lit on every coin's page, whichever coin the link names.
  if (href.startsWith(`${ROUTES.trade}/`)) return pathname.startsWith(`${ROUTES.trade}/`)
  // A bet's own page belongs to Markets (its Bets tab).
  if (href === ROUTES.markets && pathname.startsWith('/app/bets/')) return true
  return pathname === href || pathname.startsWith(`${href}/`)
}
