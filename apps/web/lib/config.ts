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

/** The Even Realities app (G2's phone app), where Sōba runs: iPhone and Android. */
export const EVEN_APP_IOS_URL = 'https://apps.apple.com/app/even-realities/id6747017725'
export const EVEN_APP_ANDROID_URL = 'https://play.google.com/store/apps/details?id=com.even.sg'

/** Client IDs Sōba accepts for device linking, with the name users recognise. */
export const KNOWN_DEVICE_CLIENTS = new Map([['soba-glasses', 'Sōba on Even G2 glasses']])
