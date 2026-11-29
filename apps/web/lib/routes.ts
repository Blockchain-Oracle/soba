/** Every page's path in one place, so links never drift from the routes. */
export const ROUTES = {
  home: '/',
  privacy: '/privacy',
  terms: '/terms',
  /** Try: Sōba's practice accounts lent to a visitor, every feature, no sign-up. */
  try: '/try',
  /** Getting Sōba onto a G2: the Even app, Even Hub (or the Beta), then link. */
  get: '/get',
  /** The walkthrough film and the Testnet proof. */
  demo: '/demo',
  /** The pretend-money sandbox: paused, unlinked, until the sandbox conversation. */
  sandbox: '/sandbox',
  signIn: '/signin',
  link: '/link',
  app: '/app',
  markets: '/app/markets',
  /** Polymarket bets: the Bets tab of Markets; one event is `betRoute(slug)`. */
  bets: '/app/markets?tab=bets',
  /** Opens the connect dialog (any page reads `?connect=`; `apps` shows the app list). */
  connect: '/app?connect=apps',
  activity: '/app/activity',
  /** Shortcuts · Price alerts · Callers. */
  automate: '/app/automate',
  /** Account · Glasses · Telegram · Trading: use `settingsRoute(tab)` for one tab. */
  settings: '/app/settings',
} as const

/** One Settings tab ("glasses" → /app/settings?tab=glasses). */
export const settingsRoute = (tab: 'account' | 'glasses' | 'telegram' | 'trading') =>
  tab === 'account' ? ROUTES.settings : `${ROUTES.settings}?tab=${tab}`

/** One app's own page ("hyperliquid" → /app/hyperliquid): its money, positions, orders and settings. */
export const appRoute = (venue: string) => `/app/${encodeURIComponent(venue)}`

/** A coin's trading view, inside Markets ("BTC" → /app/markets/BTC). */
export const tradeRoute = (symbol: string) => `${ROUTES.markets}/${encodeURIComponent(symbol)}`

/** One Polymarket event's page ("fed-decision-in-december" → /app/bets/fed-decision-in-december). */
export const betRoute = (slug: string, tokenId?: string) =>
  `/app/bets/${encodeURIComponent(slug)}${tokenId ? `?outcome=${tokenId}` : ''}`

/** The coin the Trade tab opens when none is picked. */
export const DEFAULT_TRADE_COIN = 'BTC'

/** Landing page chapters (anchors), in page order. */
export const LANDING_SECTIONS = [
  { href: '/#film', label: 'The day', hint: 'A trading day, through the lens' },
  { href: '/#try', label: 'The lens, in your browser', hint: 'Play the real lens right on this page' },
  { href: '/#apps', label: 'Apps', hint: 'The eight apps Sōba connects' },
  { href: '/#glasses', label: 'Glasses', hint: 'Even G2, and how you act on it' },
  { href: '/#get', label: 'Get it', hint: 'On your G2 in three steps' },
  { href: '/#questions', label: 'Questions', hint: 'Keys, money, demo' },
] as const
