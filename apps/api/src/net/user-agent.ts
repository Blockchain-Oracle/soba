/**
 * How Sōba's server introduces itself to public APIs. Polymarket's edge
 * rate-limits Node's default user agent outright (429 on the first request,
 * 2026-11-24); a named client is answered normally.
 */
export const USER_AGENT = 'Soba/0.1 (+https://usesoba.xyz)'
