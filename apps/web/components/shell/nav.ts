import { Activity, ChartLine, House, type LucideIcon, Settings, Zap } from 'lucide-react'
import { ROUTES } from '@/lib/routes'

/**
 * Every destination in the signed-in app, in one place: the sidebar, the
 * phone's tab bar and "More" sheet, and the command menu all read this, so a
 * page is never reachable from one and missing from another. Each connected
 * app's own page is listed separately, under "Your apps" (see sidebar).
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
      { href: ROUTES.app, label: 'Home', icon: House, keywords: ['overview', 'dashboard', 'total', 'today'] },
      {
        href: ROUTES.markets,
        label: 'Markets',
        icon: ChartLine,
        keywords: ['coins', 'trade', 'long', 'short', 'prices', 'bets', 'polymarket', 'odds', 'watchlist'],
      },
      {
        href: ROUTES.activity,
        label: 'Activity',
        icon: Activity,
        keywords: ['history', 'trades', 'receipts', 'fills'],
      },
      {
        href: ROUTES.automate,
        label: 'Automate',
        icon: Zap,
        keywords: ['shortcuts', 'alerts', 'rules', 'price alert', 'callers', 'when then'],
      },
    ],
  },
]

export const SETTINGS_ITEM: NavItem = {
  href: ROUTES.settings,
  label: 'Settings',
  icon: Settings,
  keywords: ['account', 'sign out', 'limits', 'glasses', 'g2', 'telegram', 'bot', 'tap sizes', 'sessions'],
}

export const ALL_NAV: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM]

/** The phone's tab bar: Home, Markets, (Ask), Activity; your apps and the rest are under More. */
export const TAB_BAR: NavItem[] = [ROUTES.app, ROUTES.markets, ROUTES.activity].map(
  (href) => ALL_NAV.find((item) => item.href === href)!,
)

export function isActive(pathname: string, href: string): boolean {
  if (href === ROUTES.app) return pathname === href
  // A coin's trading view and a bet's page both belong to Markets.
  if (href === ROUTES.markets && pathname.startsWith('/app/bets/')) return true
  return pathname === href || pathname.startsWith(`${href}/`)
}
