/** Public config, baked in at build time (Coolify build args in production). */
export const API_ORIGIN = process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://localhost:8787'

/** The website's own public origin (sitemap, share images, absolute links). */
export const SITE_ORIGIN = process.env.NEXT_PUBLIC_SITE_ORIGIN ?? 'http://localhost:3210'

/** Client IDs Sōba accepts for device linking, with the name users recognise. */
export const KNOWN_DEVICE_CLIENTS = new Map([['soba-glasses', 'Sōba on Even G2 glasses']])
