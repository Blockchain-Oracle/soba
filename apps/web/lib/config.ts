/** Public config, baked in at build time (Coolify build args in production). */
export const API_ORIGIN = process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://localhost:8787'

/** The website's own public origin (sitemap, share images, absolute links). */
export const SITE_ORIGIN = process.env.NEXT_PUBLIC_SITE_ORIGIN ?? 'http://localhost:3210'

/** Sōba's documentation site (its own Fumadocs app, docs/ in the repo). */
export const DOCS_URL = process.env.NEXT_PUBLIC_DOCS_URL ?? 'https://docs.usesoba.xyz'

/** Sōba's source code. */
export const GITHUB_URL = 'https://github.com/Blockchain-Oracle/soba'

/** Sōba's Telegram bot. */
export const TELEGRAM_BOT_URL = 'https://t.me/soba1_bot'

/** Client IDs Sōba accepts for device linking, with the name users recognise. */
export const KNOWN_DEVICE_CLIENTS = new Map([['soba-glasses', 'Sōba on Even G2 glasses']])
