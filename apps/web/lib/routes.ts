/** Every page's path in one place (§R5), so links never drift from the routes. */
export const ROUTES = {
  home: '/',
  privacy: '/privacy',
  /** Try (`37-`): Sōba's practice accounts lent to a visitor, every feature, no sign-up. */
  try: '/try',
  /** The pretend-money sandbox: paused, unlinked, until the sandbox conversation (R6-14). */
  sandbox: '/sandbox',
  signIn: '/signin',
  link: '/link',
  app: '/app',
  markets: '/app/markets',
  /** Polymarket bets: the Bets tab of Markets; one event is `betRoute(slug)`. */
  bets: '/app/markets?tab=bets',
  /** A coin's trade page: use `tradeRoute(symbol)`. */
  trade: '/app/trade',
  swap: '/app/swap',
  /** Staking, vaults, lending and savings on the apps you've connected (plan R4-6). */
  earn: '/app/earn',
  /** Opens the connect dialog (any page reads `?connect=`; `apps` shows the app list). */
  connect: '/app?connect=apps',
  activity: '/app/activity',
  alerts: '/app/alerts',
  shortcuts: '/app/shortcuts',
  telegram: '/app/telegram',
  glasses: '/app/glasses',
  settings: '/app/settings',
} as const

/** One app's own page ("hyperliquid" → /app/hyperliquid): its money, positions, orders and settings. */
export const appRoute = (venue: string) => `/app/${encodeURIComponent(venue)}`

/** The trade page for a coin ("BTC" → /app/trade/BTC). */
export const tradeRoute = (symbol: string) => `${ROUTES.trade}/${encodeURIComponent(symbol)}`

/** One Polymarket event's page ("fed-decision-in-december" → /app/bets/fed-decision-in-december). */
export const betRoute = (slug: string, tokenId?: string) =>
  `/app/bets/${encodeURIComponent(slug)}${tokenId ? `?outcome=${tokenId}` : ''}`

/** The coin the Trade tab opens when none is picked. */
export const DEFAULT_TRADE_COIN = 'BTC'

/** Landing page chapters (anchors). */
export const LANDING_SECTIONS = [
  { href: '/#how', label: 'How it works' },
  { href: '/#apps', label: 'Apps' },
  { href: '/#safety', label: 'Safety' },
] as const
