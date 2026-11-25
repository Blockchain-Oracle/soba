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

/** Wallet balances are polled: they change rarely and come from keyless public APIs. */
export const WALLETS = {
  pollMs: 60_000,
} as const

/** Data freshness. A card older than this shows STALE instead of pretending to be live. */
export const FRESHNESS = {
  staleAfterMs: 15_000,
  offlineAfterMs: 45_000,
  /** Polled data (wallet balances) is stale only after two missed reads, not between reads. */
  polledStaleAfterMs: 2 * WALLETS.pollMs,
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
  { id: 6, label: 'Speak a command' },
  { id: 5, label: 'Mute alerts 15 min' },
  { id: 4, label: 'Switch Live / Practice' },
  { id: 2, label: 'Refresh' },
  { id: 3, label: 'Unlink these glasses' },
] as const

export const MENU = {
  backToSession: 1,
  refresh: 2,
  unlink: 3,
  switchMode: 4,
  muteAlerts: 5,
  /** Tap-to-talk: for when holding the temple isn't handy (tap ends it). */
  voice: 6,
} as const

/** Local storage keys used by the plugin through the Even bridge. */
export const STORAGE_KEYS = {
  sessionToken: 'soba.sessionToken',
  lastDeck: 'soba.lastDeck',
  settings: 'soba.settings',
  /** Not linked, but watching the public demo: resume it after a restart. */
  demo: 'soba.demo',
} as const

/**
 * The live engine behind the website dashboard and the glasses. Data for a
 * user flows while anyone is looking (glasses, dashboard, a one-off read),
 * and keeps flowing briefly after the last viewer leaves so reloads are instant.
 */
export const LIVE = {
  /** Keep streams open this long after the last viewer leaves. */
  lingerMs: 60_000,
  /** A one-off portfolio read waits at most this long for every app to answer. */
  firstReadWaitMs: 4_000,
  /** Portfolio updates to the website, at most this often. */
  portfolioPushMs: 2_000,
  /** An app with no news for this long is shown as stale. */
  staleAfterMs: 3 * 60_000,
  /** An error that lasts this long (no good data since) is saved as the app's status. */
  errorConfirmMs: 20_000,
} as const

/** Value history: recorded while data flows, sampled hourly otherwise. */
export const HISTORY = {
  recordEveryMs: 5 * 60_000,
  sampleEveryMs: 60 * 60_000,
  /** A sampled read gives up on an app after this long. */
  sampleTimeoutMs: 15_000,
  /** Span and grid step per range. `all` starts at the oldest point (at most two years back). */
  ranges: {
    '1d': { spanMs: 24 * 60 * 60_000, stepMs: 5 * 60_000 },
    '1w': { spanMs: 7 * 24 * 60 * 60_000, stepMs: 60 * 60_000 },
    '1m': { spanMs: 30 * 24 * 60 * 60_000, stepMs: 6 * 60 * 60_000 },
    all: { spanMs: 2 * 365 * 24 * 60 * 60_000, stepMs: 24 * 60 * 60_000 },
  },
} as const

/**
 * Nansen (docs.nansen.ai) adds context Sōba can't read from the apps: a coin's
 * last 24 hours of trading (buy/sell pressure, funding, open interest, money to
 * exchanges and whales), profit and loss on EVM wallets, and alerts when money
 * moves in or out of a connected wallet. Every read costs a Nansen credit, so
 * reads are cached and shared, and capped per day.
 */
export const NANSEN = {
  /** A coin's market card is read at most this often (shared by everyone). */
  contextTtlMs: 20 * 60_000,
  /** A wallet's profit and loss is read at most this often. */
  pnlTtlMs: 60 * 60_000,
  /** Coins that get a market card on the glasses: the largest positions first. */
  contextCoins: 6,
  /** Credits the server spends a day at most; past it, Nansen lines pause until midnight UTC. */
  dailyCreditBudget: 1_500,
  timeoutMs: 15_000,
  /** Wallet alerts fire for moves of at least this many USD. */
  walletAlertMinUsd: 25,
} as const
