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
  /**
   * A new screen with up to this many changed lines is upgraded in place; more
   * rebuild the page (about the cost of two upgrades, and it follows the
   * wearer's own gesture). New values on the same screen (a price tick changes
   * up to five lines of Home) are always upgraded in place: while a rebuild
   * runs there's no input container, so a swipe or tap at that moment is lost.
   */
  maxInPlaceUpgrades: 3,
  receiptHoldMs: 3000,
  /** A tap's "Sending…" gives up after this long with no answer (the order may still have gone: check Activity). */
  sendTimeoutMs: 15_000,
} as const

/** Glyphs confirmed to render in the G2 firmware font (refs/ecosystem-even-g2-notes/docs/display.md). */
export const GLYPH = {
  up: '▲',
  down: '▼',
  pointer: '▶',
  /** A choice that isn't selected, where words and choices share a screen: choices must look like choices. */
  choice: '▷',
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
/** The setup card's Try: Sōba's practice accounts lent to this visitor (`37-try-and-first-run.md`). */
export const SETUP_TRY_ACTION = 'setup.try'
/** Leave Try for a code that links your own glasses. */
export const TRY_EXIT_ACTION = 'try.exit'

export const PAIRING = {
  clientId: 'soba-glasses',
  pollIntervalMs: 3_000,
  codeTtlMs: 10 * 60 * 1000,
} as const

/**
 * Items in the Even OS contextual menu, in the final spec's order: navigation,
 * portfolio actions, voice, utilities. One flat list (the OS has no headings).
 * At most 10, labels ≤ 32 bytes, ids non-zero and unique. Labels are verbs or
 * places, not state, because the OS doesn't refresh them. Every money item
 * opens one read-back across every app before anything is sent. Pause,
 * network and unlink live on the phone page, not here.
 */
/**
 * The Even menu (tap, then hold), up to ten items: where to go, the two things
 * to do from anywhere (New trade, Ask), and the two switches (alerts, network).
 * Pause and the network switch read as what they'll do now.
 */
export const MENU = {
  /** Back to Home's root, from anywhere. */
  home: 12,
  /** The coins to trade on the app in view (or the apps that can trade, to pick one). */
  newTrade: 15,
  /** Recent history, over the current screen (Back returns to it). */
  activity: 10,
  /** Tap-to-talk: for when holding the temple isn't handy (tap finishes). */
  voice: 6,
  /** Pause alerts and requests for 15 minutes, or resume them. */
  pause: 16,
  /** Real ⇄ Practice, on the lens and the website at once. */
  switchMode: 4,
  /** The help pages, over the current screen. */
  help: 11,
  openTry: 13,
  linkGlasses: 14,
} as const

export type LensAccess = 'offline' | 'pairing' | 'try' | 'member'

/** What the menu's switches say now: Pause or Resume, Practice or Real. */
export interface MenuState {
  paused: boolean
  mode?: 'live' | 'test'
}

/** Only offer controls the current wearer can actually use. */
export function lensMenu(
  access: LensAccess,
  state: MenuState = { paused: false },
): { id: number; label: string }[] {
  const help = { id: MENU.help, label: 'How to use' }
  if (access === 'member')
    return [
      { id: MENU.home, label: 'Home' },
      { id: MENU.newTrade, label: 'New trade' },
      { id: MENU.activity, label: 'Activity' },
      { id: MENU.voice, label: 'Ask Soba' },
      { id: MENU.pause, label: state.paused ? 'Resume alerts' : 'Pause alerts 15 min' },
      { id: MENU.switchMode, label: state.mode === 'test' ? 'Switch to Real' : 'Switch to Practice' },
      help,
    ]
  if (access === 'offline') return [help]
  if (access === 'pairing') return [{ id: MENU.openTry, label: 'Try Soba' }, help]
  // Trying Sōba on its practice accounts: what a member has, with Link in place of Real.
  return [
    { id: MENU.home, label: 'Home' },
    { id: MENU.newTrade, label: 'New trade' },
    { id: MENU.activity, label: 'Activity' },
    { id: MENU.voice, label: 'Ask Soba' },
    { id: MENU.pause, label: state.paused ? 'Resume alerts' : 'Pause alerts 15 min' },
    { id: MENU.linkGlasses, label: 'Link my glasses' },
    help,
  ]
}

/**
 * Money actions over several positions at once, each one read-back. A
 * Shortcut runs them across every app ("when I say protect…"); an app's
 * home runs Protect on that app alone (`bulk:protect:<connection id>`).
 */
export const BULK = {
  protect: 'bulk:protect',
  lock: 'bulk:lock',
  close: 'bulk:close',
} as const
export type BulkKind = keyof typeof BULK

/** Lens 2.0 (plan §R5.3): how the screens behave. */
export const LENS = {
  /** Rows on one page of Home (and of any list). */
  pageRows: 4,
  /** An alert ignores taps this long after it appears, so a tap meant for the last screen can't act on it. */
  alertGuardMs: 1_000,
  /** A spoken "yes" on a read-back sends after this long, with a bar draining; any gesture but Tap cancels. */
  voiceYesMs: 5_000,
  /**
   * An alert waiting behind a screen it can't take over (a review, Sending, a
   * Result, a frame) blinks a mark at the lens's top-right edge at this pace.
   * Text, not an image: the header already redraws each second for its ages,
   * while an image costs a Bluetooth transfer every time it changes.
   */
  waitingBlinkMs: 1_000,
  /** Left alone this long, an alert's pointer goes back to Skip or Done. */
  alertResetMs: 8_000,
  /** Full gesture hints for this many sessions, short ones after (unless set otherwise). */
  fullTipsSessions: 3,
  /** Activity events in one page of the lens's list (fills from one coin count once, as a batch). */
  activityKept: 40,
  /** A fill takes over only after the lens has been left alone this long on a passive screen. */
  fillIdleMs: 2_000,
  /** After a fill frame closes, no other fill takes over for this long (one timer for every coin and account). */
  fillCooldownMs: 60_000,
  /** After any frame closes, the screen under it stays at least this long before another frame. */
  callerHoldMs: 2_000,
  /** After an action, the Result waits at most this long for the venue's next read (before → after). */
  resultWaitMs: 2_500,
  /** Positions that get a chart (the largest first); each coin's history is read at most once a minute. */
  chartPositions: 6,
  chartTtlMs: 60_000,
  /** A bet's day of prices. */
  betChartTtlMs: 5 * 60_000,
  /** After the glasses refuse a chart image, Detail shows its full text this long before trying again. */
  pictureRetryMs: 60_000,
} as const

/**
 * Where a chart sits on the lens: the band under Detail's first two lines, down
 * to the hint, as two image tiles (the SDK takes at most 288×144 per image).
 * Matches the text frame in apps/glasses/src/glasses/layout.ts (lines at 43,
 * 82, 121, 160; the hint at 249).
 */
export const PICTURE = {
  top: 121,
  height: 128,
  width: 576,
  tileWidth: 288,
} as const

/**
 * An alert's icon: 48×48, centred on its first two lines (43–121) at the right
 * edge. Those two lines stop `room` px short of the edge so the icon never
 * covers their text.
 */
export const LENS_ICON = {
  size: 48,
  x: 576 - 48 - 8,
  y: 43 + (78 - 48) / 2,
  room: 64,
} as const

/** Local storage keys used by the plugin through the Even bridge. */
export const STORAGE_KEYS = {
  sessionToken: 'soba.sessionToken',
  lastDeck: 'soba.lastDeck',
  settings: 'soba.settings',
  /** The newest notification the wearer has seen (epoch ms), for "While you were away". */
  seenAt: 'soba.seenAt',
  /** How many times Sōba has started on these glasses (full gesture hints at first). */
  sessions: 'soba.sessions',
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
  /** A wallet's transactions (Activity) are read at most this often. */
  historyTtlMs: 10 * 60_000,
  /** Coins that get a market card on the glasses: the largest positions first. */
  contextCoins: 6,
  /** Credits the server spends a day at most; past it, Nansen lines pause until midnight UTC. */
  dailyCreditBudget: 1_500,
  timeoutMs: 15_000,
  /** Wallet alerts fire for moves of at least this many USD. */
  walletAlertMinUsd: 25,
} as const
