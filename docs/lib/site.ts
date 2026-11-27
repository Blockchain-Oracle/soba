/** The docs site's own constants: where things live, and the words used everywhere. */

/**
 * Where the app and the docs are served, read at build time (the Docker build's arguments), so a deploy on a
 * temporary address links to itself. usesoba.xyz by default.
 */
const APP_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://usesoba.xyz'
const DOCS_URL = process.env.NEXT_PUBLIC_DOCS_URL || 'https://docs.usesoba.xyz'

export const SITE = {
  name: 'Sōba',
  title: 'Sōba docs',
  /** 相場: the market. */
  kanji: '相場',
  meaning: 'the market',
  tagline: 'Eight apps. One glance. Riskiest first.',
  description:
    'Sōba puts Hyperliquid, Polymarket, your exchanges and your wallets on Even G2 glasses: see what matters, tap to act, with a read-back before any money moves.',
  url: DOCS_URL,
  app: APP_URL,
  try: `${APP_URL}/try`,
  signin: `${APP_URL}/signin`,
  repo: 'https://github.com/Blockchain-Oracle/soba',
} as const

/** Where the docs start, and the first page of each section (the top tabs). */
export const DOCS = {
  base: '/docs',
  start: '/docs/guide',
  lens: '/docs/glasses',
  apps: '/docs/apps',
  automate: '/docs/automate',
  build: '/docs/build',
} as const

/** Link previews: one size for every page. */
export const OG = { width: 1200, height: 630 } as const
