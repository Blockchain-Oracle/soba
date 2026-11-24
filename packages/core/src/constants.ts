/**
 * Every tunable number in Sōba lives here. No magic numbers elsewhere.
 * Sources for the glasses timings: Even Hub docs + measured costs in
 * refs/ecosystem-even-g2-notes/docs/performance.md and even-toolkit gestures.ts.
 */

export const APP = {
  name: 'Soba',
  brand: 'Sōba',
  tagline: 'Your trading session, one line at a time.',
} as const

/** G2 display contract (per eye). */
export const DISPLAY = {
  width: 576,
  height: 288,
  lineHeightPx: 27,
  maxLines: 9,
  /** Practical characters per line at the firmware font, used before pixel measuring. */
  approxCharsPerLine: 50,
  paddingPx: 8,
  /** textContainerUpgrade accepts up to 2000 chars; create/rebuild up to 1000. */
  maxCreateChars: 1000,
  maxUpgradeChars: 2000,
  /** Store rule: app name shown on glasses and in the listing, ≤ 20 chars. */
  maxAppNameChars: 20,
} as const

/** Text brightness levels (SDK textColor 0–4). 0 can be invisible, so dim = 2. */
export const BRIGHTNESS = {
  dim: 2,
  normal: 3,
  bright: 4,
} as const

/** Glasses rendering and input timings (milliseconds). */
export const GLASSES_TIMING = {
  renderDebounceMs: 120,
  tapCooldownMs: 220,
  tapDuplicateDebounceMs: 90,
  scrollSameDirectionMs: 350,
  scrollAfterTapSuppressMs: 110,
  scrollAfterTextUpdateMs: 80,
  lifecycleDedupMs: 600,
  bridgeCallTimeoutMs: 4000,
  receiptHoldMs: 3000,
} as const

/** Glyphs confirmed to render in the G2 firmware font (refs/ecosystem-even-g2-notes/docs/display.md). */
export const GLYPH = {
  up: '▲',
  down: '▼',
  pointer: '▶',
  dot: '·',
  barFull: '━',
  barEmpty: '─',
} as const

/** Data freshness. A card older than this shows STALE instead of pretending to be live. */
export const FRESHNESS = {
  staleAfterMs: 15_000,
  offlineAfterMs: 45_000,
} as const

/**
 * Deck pushes to the glasses. Structural changes (a position opens/closes, a
 * stop appears) go out immediately; price-only changes at most this often,
 * because every push is a Bluetooth write on the lens.
 */
export const DECK = {
  priceUpdateThrottleMs: 2_000,
  maxPositionCards: 12,
} as const

/** WebSocket between plugin and API. */
export const SOCKET = {
  path: '/ws/glasses',
  heartbeatMs: 15_000,
  reconnectBaseMs: 500,
  reconnectMaxMs: 10_000,
} as const

/** Glasses pairing (device authorization, RFC 8628). */
export const PAIRING = {
  clientId: 'soba-glasses',
  pollIntervalMs: 3_000,
  codeTtlMs: 10 * 60 * 1000,
} as const

/**
 * Items in the Even OS contextual menu (tap, then long-press). Labels ≤ 32
 * bytes, ids non-zero and unique. Labels are verbs, not state, because the OS
 * doesn't refresh them on its own.
 */
export const MENU_ITEMS = [
  { id: 1, label: 'Back to session' },
  { id: 2, label: 'Refresh' },
  { id: 3, label: 'Unlink these glasses' },
] as const

export const MENU = {
  backToSession: 1,
  refresh: 2,
  unlink: 3,
} as const

/** Local storage keys used by the plugin through the Even bridge. */
export const STORAGE_KEYS = {
  sessionToken: 'soba.sessionToken',
  lastDeck: 'soba.lastDeck',
  settings: 'soba.settings',
} as const
