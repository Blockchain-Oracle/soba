import { randomUUID } from 'node:crypto'
import {
  ALERTS,
  type AlertSettings,
  type Card,
  type CardAction,
  type ConnectionHealth,
  DECK,
  DEFAULT_GLASSES_SETTINGS,
  GLYPH,
  HISTORY,
  LIVE,
  type MicSource,
  type Mode,
  NANSEN,
  type Portfolio,
  type PortfolioConnection,
  VENUE_ORDER,
  VENUES,
  VOICE,
  type WatchItem,
  type WatchQuote,
} from '@soba/core'
import { formatCents } from '@soba/glass-format'
import { checkPositions, checkPriceAlerts, directionFor, newMemory, type Trigger } from '../alerts/rules'
import { callEvents } from '../calls/events'
import { armedCalls, type CallRow, settleCall } from '../calls/repo'
import { refreshStatus } from '../calls/status'
import { headline, ticketFromRow } from '../calls/text'
import { accountCard } from '../cards/accounts'
import {
  type AlertText,
  alertCard,
  clockTime,
  describeTrigger,
  MUTE_ACTION,
  muteAction,
  UNMUTE_ACTION,
  unmuteAction,
} from '../cards/alerts'
import {
  type CopyVenue,
  callCard,
  copyLeverage,
  decodeCopy,
  decodeIgnore,
  missedReason,
} from '../cards/calls'
import {
  buildDeck,
  type DeckUser,
  demoCard,
  deviceCard,
  howToCard,
  otherModeCard,
  receiptCard,
} from '../cards/deck'
import { formatQty, formatUsd, formatUsdPrice } from '../cards/numbers'
import { byUrgency, decodeAction, liveSessionCard, positionActions, positionCard } from '../cards/positions'
import {
  byPredictionUrgency,
  decodePredictionAction,
  predictionActions,
  predictionCard,
} from '../cards/predictions'
import { walletCard } from '../cards/wallet'
import { watchCards } from '../cards/watch'
import {
  type ConnectionRow,
  liveConnections,
  logActivity,
  recentAlertKeys,
  setConnectionHealth,
} from '../connections/repo'
import { isDemoUser } from '../demo/constants'
import { hub } from '../gateway/hub'
import { recordValue } from '../history/store'
import { coins } from '../market/coins'
import { type MarketInfo, marketInfo } from '../market/markets'
import { cachedContext, contextCard, warmContext } from '../nansen/context'
import { type WalletMove, walletMoveWords } from '../nansen/move'
import { type AlertPrefs, getAlertPrefs, getViewMode, setGlassesSettings, setMuted } from '../settings'
import { telegramNotice } from '../telegram/notify'
import { readSecret } from '../vault'
import { odds } from '../venues/polymarket/odds'
import { openWatch } from '../venues/registry'
import type {
  AccountSnapshot,
  ActionResult,
  Fill,
  PredictionAction,
  VenueAction,
  VenueWatch,
} from '../venues/types'
import { intentAvailable } from '../voice/intent'
import { speechAvailable } from '../voice/stt'
import { buildWorld, type VoiceTicket, type VoiceWorld } from '../voice/world'
import { type ContactRow, listContacts } from '../wallets/contacts'
import {
  decodeSendAction,
  runSend,
  sendActionId,
  sendRoute,
  sendWords,
  walletSessionReady,
} from '../wallets/send'
import { quoteFor } from '../watchlist/quotes'
import { addPriceAlert, addWatchItem, listWatchlist, markPriceAlertFired } from '../watchlist/repo'
import { plainReason } from './reason'

/** A viewer with no glasses: the public demo's deck as its glasses would show it. */
const PREVIEW: GlassesSink = {
  deckUser: () => ({ firstName: 'there', email: '', linkedSince: new Date() }),
  pushDeck: () => {},
  pushInterrupt: () => {},
  pushPrefs: () => {},
}

/** A spoken ticket's action id: the ticket itself stays on the server. */
const VOICE_PREFIX = 'voice|'

/** How long a (re)connecting pair of glasses waits for the first venue data. */
const FIRST_DATA_WAIT_MS = 2_500
/** Sōba's own recent orders, so their fills aren't logged twice (the receipt already is). */
const OWN_ORDERS_KEPT = 200
/** A prediction fill this close to one of Sōba's own trades (same outcome, same side) is that trade. */
const OWN_TRADE_MATCH_MS = 5 * 60_000
/** Nansen may deliver a transfer more than once; the same one within a day is shown once. */
const WALLET_MOVE_DEDUPE_MS = 24 * 60 * 60_000
/** Watched markets' 24-hour change and open state are re-read this often while live. */
const MARKET_INFO_MS = 5 * 60_000

/** A pair of open glasses for this user. */
export interface GlassesSink {
  deckUser(): DeckUser | null
  pushDeck(cards: Card[]): void
  /** Show a card over whatever is on the lens now (an alert, a send's result). */
  pushInterrupt(card: Card): void
  /** Alert settings or mute changed (the phone page shows them). */
  pushPrefs(prefs: GlassesPrefs): void
}

/** What the phone page shows: mute, alert rules, voice's microphone, and whether voice works here. */
export interface GlassesPrefs {
  mutedUntil: number | null
  alerts: AlertSettings
  mic: MicSource
  voice: boolean
}

interface Health {
  lastDataAt: number | null
  lastErrorAt: number | null
  lastError: string | null
  /** The failure saved on the connection row (null when it is saved as working). */
  saved: string | null
  confirm: ReturnType<typeof setTimeout> | null
}

/**
 * Everything live for one user: the venue streams for the apps in the mode
 * they are viewing (Live or Practice), the latest snapshots, each app's health,
 * the deck their glasses show and the portfolio their dashboard shows.
 *
 * Streams run while anyone is looking (glasses, an open dashboard, a one-off
 * read) and linger briefly after the last one leaves, so idle users cost nothing
 * and reloads are instant. While data flows, each app's value is recorded every
 * few minutes for the history chart.
 */
export class UserLive {
  private readonly sinks = new Set<GlassesSink>()
  private viewers = 0
  private running = false
  private lingerTimer: ReturnType<typeof setTimeout> | null = null
  private mode: Mode = 'live'
  /** The apps in the viewed mode. */
  private connections: ConnectionRow[] = []
  /** How many apps sit in the other mode (for the "switch" hint). */
  private otherModeApps = 0
  private readonly watches = new Map<string, { watch: VenueWatch | null; conn: ConnectionRow }>()
  private readonly snapshots = new Map<string, AccountSnapshot>()
  private readonly health = new Map<string, Health>()
  private readonly recordedBucket = new Map<string, number>()
  private readonly ownOrders: string[] = []
  /** Sōba's recent prediction trades: Polymarket's trade feed carries no order id to match. */
  private readonly ownPredictionTrades: { tokenId: string; side: 'buy' | 'sell'; at: number }[] = []
  private lastStructure = ''
  private deckTimer: ReturnType<typeof setTimeout> | null = null
  private lastDeckAt = 0
  private portfolioTimer: ReturnType<typeof setTimeout> | null = null
  private lastPortfolioAt = 0
  /** Connection syncs run one at a time so two can't start duplicate streams. */
  private syncing: Promise<void> = Promise.resolve()
  /** Saved contacts: each is one send preset on the wallet cards. */
  private contacts: ContactRow[] = []
  /** Wallet sends waiting for approval in the wallet app, by connection ("1 TON to Alice"). */
  private readonly pendingSends = new Map<string, string>()
  /** Alert rules, action sizes and mute (from the website, the phone page or the menu). */
  private prefs: AlertPrefs = { settings: DEFAULT_GLASSES_SETTINGS, mutedUntil: null }
  private readonly memory = newMemory()
  /** The alerts' cooldowns survive a restart: read back from Activity once per engine. */
  private memorySeeded = false
  private muteTimer: ReturnType<typeof setTimeout> | null = null
  /** What the user watches without holding it, and the live price feeds behind it. */
  private watchlist: WatchItem[] = []
  private marketInfos = new Map<string, MarketInfo>()
  private watchFeeds: (() => void)[] = []
  private marketInfoTimer: ReturnType<typeof setInterval> | null = null
  private watchKey = ''
  /** Telegram calls waiting on the glasses (newest first). */
  private calls: CallRow[] = []
  /** Spoken tickets waiting for their tap, by id; each is used once. */
  private readonly voiceTickets = new Map<string, { ticket: VoiceTicket; heard: string; expiresAt: number }>()

  /** The public demo: real data, no actions, ever. */
  private readonly readOnly: boolean

  constructor(private readonly userId: string) {
    this.readOnly = isDemoUser(userId)
  }

  get viewMode(): Mode {
    return this.mode
  }

  get isRunning(): boolean {
    return this.running
  }

  // ── Viewers ────────────────────────────────────────────────────────────

  /** A dashboard or a one-off read: keeps data flowing until the returned release is called. */
  retain(): () => void {
    this.viewers += 1
    this.wake()
    let released = false
    return () => {
      if (released) return
      released = true
      this.viewers -= 1
      this.maybeSleep()
    }
  }

  async attach(sink: GlassesSink): Promise<void> {
    this.sinks.add(sink)
    this.wake()
    await this.syncing
    // Don't push a deck without positions: the glasses would lose their place
    // (and a tap could land on the wrong card). Wait briefly for first data.
    await this.settle(FIRST_DATA_WAIT_MS)
    sink.pushDeck(this.deckFor(sink))
  }

  detach(sink: GlassesSink): void {
    this.sinks.delete(sink)
    this.maybeSleep()
  }

  private wake(): void {
    if (this.lingerTimer) clearTimeout(this.lingerTimer)
    this.lingerTimer = null
    if (this.running) return
    this.running = true
    void this.syncConnections()
  }

  private maybeSleep(): void {
    if (this.sinks.size + this.viewers > 0 || !this.running || this.lingerTimer) return
    this.lingerTimer = setTimeout(() => {
      this.lingerTimer = null
      if (this.sinks.size + this.viewers === 0) this.stopAll()
    }, LIVE.lingerMs)
  }

  /** Wait until every app has answered (data or an error), or the time runs out. */
  private async settle(maxMs: number): Promise<void> {
    const deadline = Date.now() + maxMs
    const pending = () =>
      [...this.watches.entries()].some(([id, { watch }]) => {
        const h = this.health.get(id)
        return watch !== null && !h?.lastDataAt && !h?.lastErrorAt
      })
    while (Date.now() < deadline && pending()) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  // ── Reads ──────────────────────────────────────────────────────────────

  /** The portfolio now, starting the streams for a moment if nobody is watching. */
  async readPortfolio(): Promise<Portfolio> {
    const release = this.retain()
    try {
      await this.syncing
      await this.settle(LIVE.firstReadWaitMs)
      return this.portfolio()
    } finally {
      release()
    }
  }

  /** Each app's value right now (for the end of the history chart). */
  liveValues(): Map<string, number | null> {
    return new Map([...this.snapshots].map(([id, s]) => [id, s.accountValueUsd]))
  }

  /** Is this connection's data flowing right now? (The sampler skips those: they are recorded already.) */
  isStreaming(connectionId: string): boolean {
    const lastDataAt = this.health.get(connectionId)?.lastDataAt
    return this.running && lastDataAt !== null && lastDataAt !== undefined
  }

  portfolio(): Portfolio {
    const connections: PortfolioConnection[] = this.connections
      .map((conn) => {
        const s = this.snapshots.get(conn.id)
        const watch = this.watches.get(conn.id)?.watch
        const positions = s?.positions ?? []
        const predictions = s?.predictions ?? []
        const state = this.healthOf(conn.id)
        return {
          connectionId: conn.id,
          venue: conn.venue,
          mode: conn.mode,
          accountRef: conn.accountRef,
          health: state,
          lastError: state === 'error' ? (this.health.get(conn.id)?.lastError ?? conn.lastError) : null,
          valueUsd: s?.accountValueUsd ?? null,
          freeUsd: s?.freeUsd ?? null,
          pnlUsd: openPnl(s),
          canTrade: !this.readOnly && Boolean(watch?.execute || watch?.executePrediction),
          positions,
          predictions,
          holdings: s?.holdings ?? [],
          asOf: s?.asOf ?? null,
        }
      })
      .sort((a, b) => VENUE_ORDER.indexOf(a.venue) - VENUE_ORDER.indexOf(b.venue))
    const values = connections.map((c) => c.valueUsd).filter((v): v is number => v !== null)
    // No total while an app is still answering: a partial sum would look like a loss.
    // Apps in error are left out (their tile says why).
    const answering = connections.some((c) => c.health === 'connecting')
    return {
      mode: this.mode,
      demo: this.readOnly,
      totals: {
        valueUsd: values.length && !answering ? values.reduce((sum, v) => sum + v, 0) : null,
        pnlUsd: connections.reduce((sum, c) => sum + c.pnlUsd, 0),
        positions: connections.reduce((sum, c) => sum + c.positions.length, 0),
        predictions: connections.reduce((sum, c) => sum + c.predictions.length, 0),
        apps: connections.length,
      },
      connections,
      asOf: Date.now(),
    }
  }

  /** The deck a pair of glasses would show now, for pages that draw the lens (the public demo). */
  previewDeck(): Card[] {
    return this.deckFor(PREVIEW)
  }

  private healthOf(connectionId: string): ConnectionHealth {
    const h = this.health.get(connectionId)
    if (!h) return 'connecting'
    if (h.lastDataAt === null) return h.lastErrorAt ? 'error' : 'connecting'
    const failing = h.lastErrorAt !== null && h.lastErrorAt > h.lastDataAt
    if (h.saved || (failing && Date.now() - (h.lastErrorAt ?? 0) >= LIVE.errorConfirmMs)) return 'error'
    if (Date.now() - h.lastDataAt > LIVE.staleAfterMs) return 'stale'
    return 'live'
  }

  // ── Changes ────────────────────────────────────────────────────────────

  /** Call after a connection is added, removed or changes status. */
  async connectionsChanged(): Promise<void> {
    if (!this.running) return
    await this.syncConnections()
    this.pushDeckNow()
    this.pushPortfolioNow()
  }

  /** Call after the user switched Live / Practice. */
  async modeChanged(): Promise<void> {
    if (!this.running) return
    await this.syncConnections()
    this.pushDeckNow()
    this.pushPortfolioNow()
  }

  // ── Glasses ────────────────────────────────────────────────────────────

  deckFor(sink: GlassesSink): Card[] {
    const user = sink.deckUser()
    if (!user) return []
    const watch = watchCards(this.watchlist, this.watchQuotes())
    if (this.connections.length === 0) {
      const [first, ...rest] = buildDeck(user, 0)
      const session = this.otherModeApps > 0 ? otherModeCard(user, this.mode, this.otherModeApps) : first
      return session ? [this.withMute(session, user.timeZone), ...this.callCards(), ...watch, ...rest] : rest
    }
    const snapshots = [...this.snapshots.values()]
    const positions = snapshots
      .flatMap((s) => s.positions)
      .sort(byUrgency)
      .slice(0, DECK.maxPositionCards)
    const predictions = snapshots
      .flatMap((s) => s.predictions ?? [])
      .sort(byPredictionUrgency)
      .slice(0, DECK.maxPositionCards)
    const accounts = [...snapshots]
      .sort((a, b) => VENUE_ORDER.indexOf(a.venue) - VENUE_ORDER.indexOf(b.venue))
      .map((s) =>
        VENUES[s.venue].kind === 'wallet'
          ? walletCard(s, {
              sends: this.walletSends(s.connectionId),
              pending: this.pendingSends.get(s.connectionId) ?? null,
            })
          : accountCard(s),
      )
      .filter((card): card is Card => card !== null)
    const presets = this.prefs.settings.presets
    // Nansen market cards: the first few coins held, each once, right after its position.
    const contextCoins = [...new Set(positions.map((p) => p.symbol))].slice(0, NANSEN.contextCoins)
    warmContext(contextCoins, () => this.scheduleDeckPush())
    const shownContext = new Set<string>()
    const positionCards = positions.flatMap((p) => {
      const card = this.canTrade(p.connectionId)
        ? positionCard(p, presets)
        : { ...positionCard(p), actions: [] }
      if (shownContext.has(p.symbol) || !contextCoins.includes(p.symbol)) return [card]
      const context = cachedContext(p.symbol)
      const market = context ? contextCard(context, p.mode) : null
      if (!market) return [card]
      shownContext.add(p.symbol)
      return [card, market]
    })
    const session = liveSessionCard({
      firstName: user.firstName,
      snapshots,
      connectedApps: new Set(this.connections.map((c) => c.venue)).size,
      mode: this.mode,
    })
    return [
      this.readOnly ? { ...session, title: `${session.title} demo` } : this.withMute(session, user.timeZone),
      ...this.callCards(),
      ...positionCards,
      ...predictions.map((p) => predictionCard(p, undefined, presets)),
      ...accounts,
      ...watch,
      howToCard(),
      this.readOnly ? demoCard() : deviceCard(user),
    ]
  }

  /** Only apps Sōba can trade on offer actions: watch-only logins and the demo show numbers. */
  private canTrade(connectionId: string): boolean {
    return !this.readOnly && Boolean(this.watches.get(connectionId)?.watch?.execute)
  }

  /** While muted, the session card says until when and offers to unmute. */
  private withMute(session: Card, timeZone: string | undefined): Card {
    const until = this.mutedUntil()
    if (until === null) return session
    return {
      ...session,
      body: [
        ...session.body.slice(0, 3),
        { text: `Alerts muted till ${clockTime(until, timeZone)}`, tone: 'dim' },
      ],
      actions: [unmuteAction()],
    }
  }

  // ── Alerts and watchlist ───────────────────────────────────────────────

  /** Alerts are off the lens until this time (null: on). */
  private mutedUntil(): number | null {
    const until = this.prefs.mutedUntil
    return until !== null && until > Date.now() ? until : null
  }

  private setPrefs(prefs: AlertPrefs): void {
    const changed =
      prefs.mutedUntil !== this.prefs.mutedUntil ||
      JSON.stringify(prefs.settings.alerts) !== JSON.stringify(this.prefs.settings.alerts) ||
      prefs.settings.voice.mic !== this.prefs.settings.voice.mic
    this.prefs = prefs
    if (this.muteTimer) clearTimeout(this.muteTimer)
    this.muteTimer = null
    const until = this.mutedUntil()
    // When the mute runs out, the session card drops its "muted" line and the website follows.
    if (until !== null) {
      this.muteTimer = setTimeout(() => {
        this.muteTimer = null
        this.prefs = { ...this.prefs, mutedUntil: null }
        this.sendPrefs()
        this.pushDeckNow()
      }, until - Date.now())
      this.muteTimer.unref?.()
    }
    if (changed) this.sendPrefs()
  }

  private sendPrefs(): void {
    const prefs = this.currentPrefs()
    for (const sink of this.sinks) sink.pushPrefs(prefs)
    hub.publishPrefs(this.userId, prefs.mutedUntil)
  }

  /** The prefs the phone page shows when it connects. */
  currentPrefs(): GlassesPrefs {
    return {
      mutedUntil: this.mutedUntil(),
      alerts: this.prefs.settings.alerts,
      mic: this.prefs.settings.voice.mic,
      voice: speechAvailable() && intentAvailable(),
    }
  }

  /** The phone page picked voice's microphone: saved, and the glasses use it from the next command. */
  async setMic(mic: MicSource): Promise<void> {
    if (this.readOnly) return
    const settings = { ...this.prefs.settings, voice: { mic } }
    await setGlassesSettings(this.userId, settings)
    this.setPrefs({ ...this.prefs, settings })
  }

  /** Mute alerts for ALERTS.muteMs (again restarts the clock), or unmute. Returns the end, or null. */
  async mute(on: boolean): Promise<number | null> {
    const until = await setMuted(this.userId, on)
    this.setPrefs({ ...this.prefs, mutedUntil: until })
    this.sendPrefs()
    this.pushDeckNow()
    return until
  }

  /** Settings changed on the website: new sizes on the cards, new alert lines. */
  async prefsChanged(): Promise<void> {
    this.setPrefs(await getAlertPrefs(this.userId))
    this.pushDeckNow()
  }

  /** The watchlist or its alerts changed on the website. */
  async watchlistChanged(): Promise<void> {
    if (!this.running || this.readOnly) return
    this.watchlist = await listWatchlist(this.userId)
    this.syncWatchFeeds()
    this.pushDeckNow()
  }

  private watchQuotes(): Map<string, WatchQuote> {
    return new Map(this.watchlist.map((item) => [item.id, quoteFor(item, this.marketInfos)]))
  }

  /** Subscribe to the prices the watchlist needs (shared feeds), and only when it changed. */
  private syncWatchFeeds(): void {
    // Call cards show the price now and size copies from it, so their coins stream too.
    const coinsWatched = this.watchlist.some((i) => i.kind === 'coin') || this.calls.length > 0
    const tokenIds = this.watchlist.flatMap((i) => (i.kind === 'market' ? [i.tokenId] : []))
    const key = `${coinsWatched}|${tokenIds.join(',')}`
    if (key === this.watchKey) return
    this.stopWatchFeeds()
    this.watchKey = key
    const onQuote = () => this.onQuotes()
    if (coinsWatched) this.watchFeeds.push(coins.subscribe(onQuote))
    if (tokenIds.length) {
      this.watchFeeds.push(odds.subscribe(tokenIds, onQuote))
      const refresh = () =>
        void marketInfo(tokenIds).then((infos) => {
          this.marketInfos = infos
          this.scheduleDeckPush()
        })
      refresh()
      this.marketInfoTimer = setInterval(refresh, MARKET_INFO_MS)
    }
  }

  private stopWatchFeeds(): void {
    for (const stop of this.watchFeeds) stop()
    this.watchFeeds = []
    if (this.marketInfoTimer) clearInterval(this.marketInfoTimer)
    this.marketInfoTimer = null
    this.watchKey = ''
  }

  /** A watched price moved: check its alerts; the lens catches up at the deck's pace. */
  private onQuotes(): void {
    if (!this.running) return
    const quotes = this.watchQuotes()
    const checks = this.watchlist.flatMap((item) =>
      item.alerts.map((alert) => ({ itemId: item.id, alert, price: quotes.get(item.id)?.price ?? null })),
    )
    const fired = checkPriceAlerts(checks)
    if (fired.length) void this.fire(fired)
    if (this.sinks.size > 0) this.scheduleDeckPush()
  }

  private checkPositionAlerts(): void {
    if (this.readOnly) return
    const snapshots = [...this.snapshots.values()]
    const fired = checkPositions(
      this.memory,
      snapshots.flatMap((s) => s.positions),
      snapshots.flatMap((s) => s.predictions ?? []),
      this.prefs.settings.alerts,
      Date.now(),
    )
    if (fired.length) void this.fire(fired)
  }

  /** Log every alert in Activity; show the most urgent on the lens and the website (unless muted). */
  private async fire(triggers: Trigger[]): Promise<void> {
    const items = new Map(this.watchlist.map((i) => [i.id, i]))
    const now = Date.now()
    const shown: Trigger[] = []
    for (const trigger of triggers) {
      if (trigger.kind === 'price') {
        // One time only: mark it here at once, and in the database only if nobody else did.
        trigger.alert.firedAt = now
        if (!(await markPriceAlertFired(trigger.alert.id, now).catch(() => false))) continue
      }
      shown.push(trigger)
    }
    if (shown.length === 0) return
    const muted = this.mutedUntil() !== null
    for (const trigger of shown) {
      const text = describeTrigger(trigger, items)
      const source =
        trigger.kind === 'liquidation' || trigger.kind === 'move'
          ? trigger.position
          : trigger.kind === 'odds'
            ? trigger.prediction
            : null
      await logActivity({
        userId: this.userId,
        connectionId: source?.connectionId ?? null,
        venue: source?.venue ?? null,
        mode: source?.mode ?? null,
        kind: 'alert',
        status: muted ? 'muted' : 'done',
        summary: text.summary,
        detail: { rule: trigger.kind, key: trigger.key },
      }).catch(() => {})
    }
    hub.publishActivity(this.userId)
    if (shown.some((t) => t.kind === 'price')) this.pushDeckNow()
    const top = shown[0]
    if (!top || muted) return
    const text = describeTrigger(top, items)
    if (shown.length > 1 && text.lines.length < 4) {
      text.lines.push(`+${shown.length - 1} more in Activity`)
    }
    this.notify(text, this.alertActions(top))
  }

  /** The alert on the lens (over whatever shows), as a toast on open website tabs, and in Telegram. */
  private notify(text: AlertText, actions: CardAction[], options: { telegram?: boolean } = {}): void {
    if (this.mutedUntil() !== null) return
    const card = alertCard(text, actions)
    for (const sink of this.sinks) sink.pushInterrupt(card)
    hub.publishAlert(this.userId, { title: text.title, lines: text.lines, at: Date.now() })
    if (options.telegram !== false)
      void telegramNotice(this.userId, 'alert', { title: text.title, text: text.lines })
  }

  /** What to do about it, right there: the position's own actions (when Sōba can trade), and mute. */
  private alertActions(trigger: Trigger): CardAction[] {
    const presets = this.prefs.settings.presets
    const own =
      (trigger.kind === 'liquidation' || trigger.kind === 'move') &&
      this.canTrade(trigger.position.connectionId)
        ? positionActions(trigger.position, presets)
        : trigger.kind === 'odds'
          ? predictionActions(trigger.prediction, presets)
          : []
    return [...own.slice(0, 7), muteAction()]
  }

  // ── Telegram calls ─────────────────────────────────────────────────────

  /** Apps in the viewed mode that can open this coin: trading enabled and the market listed. */
  private copyVenues(call: CallRow): CopyVenue[] {
    return this.connections.flatMap((conn) => {
      const watch = this.watches.get(conn.id)?.watch
      if (!watch?.open || watch.lists?.(call.symbol) === false) return []
      return [{ connectionId: conn.id, venue: conn.venue, mode: conn.mode }]
    })
  }

  private callCards(): Card[] {
    const presets = this.prefs.settings.presets
    return this.calls.map((call) =>
      callCard({
        call,
        price: coins.quote(call.symbol).price,
        venues: this.copyVenues(call),
        presets,
        canTrade: !this.readOnly,
      }),
    )
  }

  /** A call arrived, was copied, ignored, expired, or reached a target: refresh, and show a new one. */
  async callsChanged(arrived?: string): Promise<void> {
    if (!this.running || this.readOnly) return
    this.calls = await armedCalls(this.userId)
    this.syncWatchFeeds()
    this.pushDeckNow()
    const call = arrived ? this.calls.find((c) => c.id === arrived) : undefined
    if (!call || !this.prefs.settings.alerts.calls.on || this.mutedUntil() !== null) return
    // New calls show over the lens at once, with their copy buttons.
    const card = this.callCards().find((c) => c.id.endsWith(call.id))
    if (card) for (const sink of this.sinks) sink.pushInterrupt(card)
  }

  /** Copy a call on one app: margin and leverage from the presets, the call's stop and first target. */
  private async executeCopy(
    callId: string,
    connectionId: string,
  ): Promise<{ result: ActionResult; title: string }> {
    const call = this.calls.find((c) => c.id === callId)
    const entry = this.watches.get(connectionId)
    const title = entry ? VENUES[entry.conn.venue].name : 'Telegram call'
    if (!call)
      return {
        title,
        result: { ok: false, headline: 'That call moved on', detail: 'It was copied, ignored or expired' },
      }
    if (!entry?.watch?.open)
      return { title, result: { ok: false, headline: 'This app can’t trade from Sōba' } }
    const price = coins.quote(call.symbol).price
    const missed = missedReason(call, price)
    if (missed) return { title, result: { ok: false, headline: 'Too late to copy', detail: missed } }
    const presets = this.prefs.settings.presets
    const result = await entry.watch.open({
      symbol: call.symbol,
      side: call.side,
      marginUsd: presets.copyMarginUsd,
      leverage: copyLeverage(call, presets),
      stop: call.stop,
      takeProfit: call.targets[0] ?? null,
    })
    this.rememberOrder(result.venueRef)
    const { conn } = entry
    if (result.ok) {
      const settled = await settleCall(call.id, 'copied', {
        copyConnectionId: conn.id,
        copyVenue: conn.venue,
        copyMode: conn.mode,
        copyRef: result.venueRef ?? null,
        copyFillPrice: result.fillPrice ?? null,
        copySize: result.size ?? null,
      })
      if (settled) void refreshStatus(settled)
    }
    await logActivity({
      userId: this.userId,
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      kind: 'copy',
      status: result.ok ? 'done' : 'failed',
      summary: [result.headline, result.detail].filter(Boolean).join(' · '),
      detail: {
        callId: call.id,
        call: headline(ticketFromRow(call)),
        from: call.sourceTitle,
        venueRef: result.venueRef ?? null,
      },
    }).catch(() => {})
    hub.publishActivity(this.userId)
    if (!result.ok) {
      void telegramNotice(this.userId, 'receipt', {
        title: `${title}: copy failed`,
        text: [
          `${headline(ticketFromRow(call))} from ${call.sourceTitle}`,
          [result.headline, result.detail].filter(Boolean).join(' · '),
        ],
      })
    }
    await this.callsChanged()
    return { title, result }
  }

  private async executeIgnore(callId: string): Promise<{ result: ActionResult; title: string }> {
    const settled = await settleCall(callId, 'ignored')
    if (settled) void refreshStatus(settled)
    await this.callsChanged()
    return {
      title: 'Telegram call',
      result: settled
        ? { ok: true, headline: 'Call ignored' }
        : { ok: false, headline: 'That call moved on' },
    }
  }

  // ── Wallet sends ───────────────────────────────────────────────────────

  /** The sends a wallet offers: one per contact whose preset fits this wallet and mode. */
  private walletSends(connectionId: string): { actionId: string; label: string; readBack: string[] }[] {
    const conn = this.connections.find((c) => c.id === connectionId)
    if (!conn || this.readOnly) return []
    return this.contacts.flatMap((contact) => {
      const route = sendRoute(conn, contact)
      if (!route) return []
      return [{ actionId: sendActionId(conn.id, contact.id), ...sendWords(conn, contact, route.chain) }]
    })
  }

  /** Contacts were added or removed on the website: the wallet cards follow. */
  async contactsChanged(): Promise<void> {
    this.contacts = await listContacts(this.userId)
    this.pushDeckNow()
  }

  /**
   * Ask the wallet and come straight back: approving can take minutes on the
   * phone, so the glasses aren't held on "Sending…". The answer arrives later
   * as a card over the lens, and in Activity.
   */
  private async executeSend(
    connectionId: string,
    contactId: string,
  ): Promise<{ result: ActionResult; title: string }> {
    const conn = this.connections.find((c) => c.id === connectionId)
    const contact = this.contacts.find((c) => c.id === contactId)
    const title = conn ? VENUES[conn.venue].name : 'Sōba'
    if (!conn || !contact)
      return { title, result: { ok: false, headline: 'That send is no longer available' } }
    const route = sendRoute(conn, contact)
    if (!route)
      return {
        title,
        result: {
          ok: false,
          headline: 'This wallet can’t send that',
          detail: 'Check the contact on the website',
        },
      }
    if (this.pendingSends.has(conn.id)) {
      return {
        title,
        result: {
          ok: false,
          headline: 'One send is already waiting',
          detail: `Approve or decline it in ${title}`,
        },
      }
    }
    if (!(await walletSessionReady(conn))) {
      return {
        title,
        result: { ok: false, headline: `${title} isn’t connected`, detail: 'Reconnect it on the website' },
      }
    }
    const words = sendWords(conn, contact, route.chain)
    const what = words.label.replace(/^Send /, '')
    this.pendingSends.set(conn.id, what)
    this.pushDeckNow()

    void runSend(conn, contact, route.chain).then(async (outcome) => {
      this.pendingSends.delete(conn.id)
      await logActivity({
        userId: this.userId,
        connectionId: conn.id,
        venue: conn.venue,
        mode: conn.mode,
        kind: 'send',
        status: outcome.ok ? 'done' : 'failed',
        summary: outcome.ok ? outcome.headline : `${outcome.headline}: ${what}`,
        detail: {
          to: contact.name,
          address: contact.address,
          amount: contact.amount,
          asset: contact.asset,
          venueRef: outcome.ref,
          url: outcome.url,
          note: outcome.detail,
        },
      }).catch(() => {})
      hub.publishActivity(this.userId)
      void telegramNotice(this.userId, 'receipt', {
        title,
        text: [outcome.headline, outcome.detail ?? '', outcome.url ?? ''].filter(Boolean),
      })
      const card = receiptCard({
        title,
        lines: [outcome.headline, outcome.detail ?? ''].filter(Boolean),
        ok: outcome.ok,
      })
      for (const sink of this.sinks) sink.pushInterrupt(card)
      void this.watches.get(conn.id)?.watch?.refresh()
      this.pushDeckNow()
    })

    return { title, result: { ok: true, headline: `Open ${title} to approve`, detail: what } }
  }

  /** `timeZone`: the glasses', for any clock time in the receipt. */
  async execute(actionId: string, timeZone?: string): Promise<{ result: ActionResult; title: string }> {
    if (this.readOnly) {
      return {
        title: 'Sōba demo',
        result: { ok: false, headline: 'The demo is read-only', detail: 'Link your own to trade' },
      }
    }
    if (actionId === MUTE_ACTION || actionId === UNMUTE_ACTION) {
      const until = await this.mute(actionId === MUTE_ACTION)
      return {
        title: 'Alerts',
        result:
          until === null
            ? { ok: true, headline: 'Alerts are on', detail: 'They show on the lens again' }
            : {
                ok: true,
                headline: `Muted till ${clockTime(until, timeZone)}`,
                detail: 'They still land in Activity',
              },
      }
    }
    const copy = decodeCopy(actionId)
    if (copy) return this.executeCopy(copy.callId, copy.connectionId)
    const ignore = decodeIgnore(actionId)
    if (ignore) return this.executeIgnore(ignore)
    const presets = this.prefs.settings.presets
    const send = decodeSendAction(actionId)
    if (send) return this.executeSend(send.connectionId, send.contactId)
    const prediction = decodePredictionAction(actionId, presets)
    if (prediction) return this.executePrediction(prediction.connectionId, prediction.action)
    if (actionId.startsWith(VOICE_PREFIX)) return this.executeVoice(actionId, timeZone)
    const decoded = decodeAction(actionId, presets)
    if (!decoded)
      return { title: 'Sōba', result: { ok: false, headline: 'That action is no longer available' } }
    return this.runVenueAction(decoded.connectionId, decoded.action)
  }

  /** A checked action on one position (a preset from the card, or a spoken ticket). */
  private async runVenueAction(
    connectionId: string,
    action: VenueAction,
    extra: Record<string, unknown> = {},
  ): Promise<{ result: ActionResult; title: string }> {
    const entry = this.watches.get(connectionId)
    const snapshot = this.snapshots.get(connectionId)
    const { instrument, side } = action
    const position = snapshot?.positions.find((p) => p.instrument === instrument && p.side === side)
    if (!entry?.watch || !position) {
      return {
        title: 'Sōba',
        result: { ok: false, headline: 'Position not found', detail: 'It may have closed' },
      }
    }
    const { conn, watch } = entry
    const title = VENUES[conn.venue].name
    const result: ActionResult = watch.execute
      ? await watch.execute(action, position)
      : {
          ok: false,
          headline: 'This connection is read-only',
          detail: 'Approve Sōba on the website to trade',
        }
    this.rememberOrder(result.venueRef)
    await logActivity({
      userId: this.userId,
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      kind: action.kind,
      status: result.ok ? 'done' : 'failed',
      summary: [result.headline, result.detail].filter(Boolean).join(' · '),
      detail: { action, venueRef: result.venueRef ?? null, ...extra },
    })
    hub.publishActivity(this.userId)
    void telegramNotice(this.userId, 'receipt', {
      title: result.ok ? title : `${title}: not done`,
      text: [[result.headline, result.detail].filter(Boolean).join(' · ')],
    })
    void watch.refresh()
    return { result, title }
  }

  private async executePrediction(
    connectionId: string,
    action: PredictionAction,
    extra: Record<string, unknown> = {},
  ): Promise<{ result: ActionResult; title: string }> {
    const entry = this.watches.get(connectionId)
    const holding = this.snapshots.get(connectionId)?.predictions?.find((p) => p.tokenId === action.tokenId)
    if (!entry?.watch || !holding) {
      return {
        title: 'Sōba',
        result: { ok: false, headline: 'Holding not found', detail: 'It may have been sold' },
      }
    }
    const { conn, watch } = entry
    const result: ActionResult = watch.executePrediction
      ? await watch.executePrediction(action, holding)
      : {
          ok: false,
          headline: conn.mode === 'test' ? 'Practice is read-only here' : 'This connection is read-only',
          detail: conn.mode === 'test' ? 'Switch to Live to trade' : 'Turn on trading on the website',
        }
    this.rememberOrder(result.venueRef)
    if (result.ok) {
      this.ownPredictionTrades.push({ tokenId: action.tokenId, side: action.kind, at: Date.now() })
      if (this.ownPredictionTrades.length > OWN_ORDERS_KEPT) this.ownPredictionTrades.shift()
    }
    await logActivity({
      userId: this.userId,
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      kind: action.kind,
      status: result.ok ? 'done' : 'failed',
      summary: [result.headline, result.detail].filter(Boolean).join(' · '),
      detail: { action, market: holding.title, venueRef: result.venueRef ?? null, ...extra },
    })
    hub.publishActivity(this.userId)
    void telegramNotice(this.userId, 'receipt', {
      title: result.ok ? VENUES[conn.venue].name : `${VENUES[conn.venue].name}: not done`,
      text: [[result.headline, result.detail].filter(Boolean).join(' · '), holding.title],
    })
    void watch.refresh()
    return { result, title: VENUES[conn.venue].name }
  }

  // ── Voice ──────────────────────────────────────────────────────────────

  /**
   * What a spoken command can see and touch now: the viewed mode's positions,
   * bets and watchlist, plus the other actions on the lens (sends, calls, mute).
   */
  voiceWorld(sink: GlassesSink): VoiceWorld {
    const shortcuts = this.deckFor(sink)
      .filter((card) => card.kind === 'wallet' || card.kind === 'call' || card.kind === 'session')
      .flatMap((card) => card.actions.map((action) => ({ title: card.title, mode: card.mode, action })))
    return buildWorld({
      portfolio: this.portfolio(),
      watchlist: this.watchlist,
      quotes: this.watchQuotes(),
      shortcuts,
      presets: this.prefs.settings.presets,
      readOnly: this.readOnly,
      marketOf: cachedContext,
    })
  }

  /** Keep a checked spoken ticket for its tap; the plugin only ever sees `voice|<id>`. */
  holdVoiceTicket(ticket: VoiceTicket, heard: string): string {
    const now = Date.now()
    for (const [id, held] of this.voiceTickets) if (held.expiresAt < now) this.voiceTickets.delete(id)
    const id = randomUUID()
    this.voiceTickets.set(id, { ticket, heard, expiresAt: now + VOICE.ticketTtlMs })
    return `${VOICE_PREFIX}${id}`
  }

  /** The tap on a spoken ticket's read-back: used once, and only while fresh. */
  private async executeVoice(
    actionId: string,
    timeZone: string | undefined,
  ): Promise<{ result: ActionResult; title: string }> {
    const id = actionId.slice(VOICE_PREFIX.length)
    const held = this.voiceTickets.get(id)
    this.voiceTickets.delete(id)
    if (!held || held.expiresAt < Date.now()) {
      return { title: 'Sōba', result: { ok: false, headline: 'That one expired', detail: 'Say it again' } }
    }
    const { ticket, heard } = held
    const extra = { via: 'voice', heard }
    switch (ticket.kind) {
      case 'venue':
        return this.runVenueAction(ticket.connectionId, ticket.action, extra)
      case 'prediction':
        return this.executePrediction(ticket.connectionId, ticket.action, extra)
      case 'alert':
        return { title: 'Alerts', result: await this.setSpokenAlert(ticket) }
      case 'shortcut':
        return this.execute(ticket.actionId, timeZone)
    }
  }

  /** A spoken price alert: the coin joins the watchlist if it isn't there, like on the website. */
  private async setSpokenAlert(ticket: Extract<VoiceTicket, { kind: 'alert' }>): Promise<ActionResult> {
    const find = (items: WatchItem[]) =>
      ticket.watchItemId
        ? items.find((i) => i.id === ticket.watchItemId)
        : items.find((i) => i.kind === 'coin' && i.symbol === ticket.coin)
    let items = await listWatchlist(this.userId)
    let item = find(items)
    if (!item && ticket.coin) {
      if (items.length >= ALERTS.maxWatchItems) {
        return { ok: false, headline: 'Your watchlist is full', detail: 'Remove one on the website' }
      }
      if (!(await coins.isListed(ticket.coin))) {
        return { ok: false, headline: `${ticket.coin} isn’t on Hyperliquid` }
      }
      await addWatchItem(this.userId, { kind: 'coin', symbol: ticket.coin, price: null })
      items = await listWatchlist(this.userId)
      item = find(items)
    }
    if (!item) return { ok: false, headline: 'Not on your watchlist any more' }
    if (item.alerts.length >= ALERTS.maxRulesPerItem) {
      return {
        ok: false,
        headline: `At most ${ALERTS.maxRulesPerItem} alerts each`,
        detail: 'Remove one on the website',
      }
    }
    await coins.ready().catch(() => {})
    const price =
      item.kind === 'coin' ? coins.quote(item.symbol).price : (this.watchQuotes().get(item.id)?.price ?? null)
    if (price === null) return { ok: false, headline: 'No price yet', detail: 'Try again in a moment' }
    const direction = directionFor(ticket.value, price)
    await addPriceAlert(this.userId, item.id, direction, ticket.value)
    await this.watchlistChanged()
    hub.publishWatchlist(this.userId)
    const name = item.kind === 'coin' ? item.symbol : item.outcome
    const line = item.kind === 'coin' ? formatUsdPrice(ticket.value) : formatCents(ticket.value)
    return {
      ok: true,
      headline: `Alert set: ${name} ${direction === 'above' ? 'above' : 'below'} ${line}`,
      detail: 'Once, then it rests',
    }
  }

  private rememberOrder(venueRef: string | undefined): void {
    if (!venueRef) return
    this.ownOrders.push(venueRef)
    if (this.ownOrders.length > OWN_ORDERS_KEPT) this.ownOrders.shift()
  }

  // ── Streams ────────────────────────────────────────────────────────────

  private syncConnections(): Promise<void> {
    this.syncing = this.syncing
      .then(() => this.doSync())
      .catch((error) => {
        console.warn(`[live] sync failed: ${String(error).slice(0, 120)}`)
      })
    return this.syncing
  }

  private async doSync(): Promise<void> {
    if (!this.running) return
    const [all, mode, contacts, prefs, watchlist, calls] = await Promise.all([
      liveConnections(this.userId),
      getViewMode(this.userId),
      listContacts(this.userId),
      getAlertPrefs(this.userId),
      this.readOnly ? Promise.resolve([]) : listWatchlist(this.userId),
      this.readOnly ? Promise.resolve([]) : armedCalls(this.userId),
    ])
    this.contacts = contacts
    if (!this.running) return
    this.setPrefs(prefs)
    this.watchlist = watchlist
    this.calls = calls
    this.syncWatchFeeds()
    if (!this.memorySeeded && !this.readOnly) {
      this.memorySeeded = true
      const since = new Date(Date.now() - ALERTS.cooldownMs)
      for (const [key, at] of await recentAlertKeys(this.userId, since).catch(
        () => new Map<string, number>(),
      ))
        this.memory.firedAt.set(key, at)
    }
    const modeChanged = mode !== this.mode
    this.mode = mode
    this.connections = all.filter((c) => c.mode === mode)
    this.otherModeApps = all.length - this.connections.length
    const wanted = new Map(this.connections.map((c) => [c.id, c]))
    for (const [id, entry] of this.watches) {
      const next = wanted.get(id)
      // Same login, same keys and settings: keep streaming. A new key or a
      // trading switch (Polymarket session key) needs a fresh stream.
      if (next && fingerprint(next) === fingerprint(entry.conn)) {
        entry.conn = next
        continue
      }
      entry.watch?.stop()
      const h = this.health.get(id)
      if (h?.confirm) clearTimeout(h.confirm)
      this.watches.delete(id)
      this.snapshots.delete(id)
      this.health.delete(id)
    }
    for (const conn of this.connections) {
      if (this.watches.has(conn.id)) continue
      this.health.set(conn.id, {
        lastDataAt: null,
        lastErrorAt: null,
        lastError: null,
        saved: conn.status === 'error' ? conn.lastError : null,
        confirm: null,
      })
      const watch = await this.startWatch(conn)
      if (!this.running) {
        watch?.stop()
        return
      }
      this.watches.set(conn.id, { watch, conn })
    }
    if (modeChanged) hub.publishMode(this.userId, mode)
  }

  private async startWatch(conn: ConnectionRow): Promise<VenueWatch | null> {
    try {
      const secret = conn.secretId ? await readSecret(this.userId, conn.secretId) : null
      const watch = openWatch(conn, secret, {
        onSnapshot: (snapshot) => this.onSnapshot(conn.id, snapshot),
        onError: (message) => this.onError(conn, message),
        onFill: (fill) => void this.onFill(conn, fill),
      })
      if (!watch) {
        const name = VENUES[conn.venue].name
        this.onError(conn, secret ? `Sōba can’t read ${name} yet` : `The key is missing. Reconnect ${name}`)
      }
      return watch
    } catch (error) {
      this.onError(conn, `Couldn’t start: ${String(error).slice(0, 200)}`)
      return null
    }
  }

  private onSnapshot(connectionId: string, snapshot: AccountSnapshot): void {
    if (!this.watches.has(connectionId) && !this.health.has(connectionId)) return
    this.snapshots.set(connectionId, snapshot)
    const h = this.health.get(connectionId)
    if (h) {
      h.lastDataAt = Date.now()
      if (h.confirm) clearTimeout(h.confirm)
      h.confirm = null
      if (h.saved) {
        h.saved = null
        void setConnectionHealth(connectionId, null).catch(() => {})
      }
    }
    this.record(snapshot)
    this.checkPositionAlerts()
    this.scheduleDeckPush()
    this.schedulePortfolio()
  }

  private onError(conn: ConnectionRow, message: string): void {
    console.warn(`[live] ${conn.venue} ${conn.id}: ${message}`)
    const h = this.health.get(conn.id)
    if (!h) return
    h.lastErrorAt = Date.now()
    h.lastError = plainReason(VENUES[conn.venue].name, message)
    if (h.lastDataAt === null) this.schedulePortfolio()
    if (h.confirm) return
    // Venues blip; only an error that lasts (no good data since) becomes the app's status.
    h.confirm = setTimeout(() => {
      h.confirm = null
      const stillFailing = (h.lastErrorAt ?? 0) > (h.lastDataAt ?? 0)
      if (stillFailing && h.saved !== h.lastError) {
        h.saved = h.lastError
        void setConnectionHealth(conn.id, h.lastError).catch(() => {})
      }
      this.schedulePortfolio()
    }, LIVE.errorConfirmMs)
  }

  /** Fills from anywhere (the venue's app, a bot, Sōba): Sōba's own already have a receipt. */
  private async onFill(conn: ConnectionRow, fill: Fill): Promise<void> {
    if (fill.orderId && this.ownOrders.includes(fill.orderId)) return
    const ours = this.ownPredictionTrades.some(
      (t) =>
        t.tokenId === fill.tokenId && t.side === fill.side && Math.abs(fill.at - t.at) < OWN_TRADE_MATCH_MS,
    )
    if (ours) return
    const verb = fill.side === 'buy' ? 'Bought' : 'Sold'
    const summary = fill.outcome
      ? `${verb} ${formatQty(fill.size)} ${fill.outcome} at ${formatCents(fill.price)} · ${fill.market}`
      : `${verb} ${formatQty(fill.size)} ${fill.market} at ${formatUsdPrice(fill.price)}${
          fill.valueUsd ? ` · ${formatUsd(fill.valueUsd)}` : ''
        }`
    await logActivity({
      userId: this.userId,
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      kind: 'fill',
      status: 'done',
      summary,
      detail: { fill },
    }).catch(() => {})
    hub.publishActivity(this.userId)
    if (this.prefs.settings.alerts.fills.on && !this.readOnly) {
      const what = fill.outcome ? `${fill.outcome} ${GLYPH.dot} ${fill.market}` : fill.market
      this.notify(
        {
          title: VENUES[conn.venue].name,
          mode: conn.mode,
          lines: [
            `Filled: ${verb.toLowerCase()} ${formatQty(fill.size)}`,
            what,
            fill.outcome ? `at ${formatCents(fill.price)}` : `at ${formatUsdPrice(fill.price)}`,
          ],
          summary,
        },
        [muteAction()],
        { telegram: false },
      )
    }
    if (!this.readOnly) {
      void telegramNotice(this.userId, 'receipt', {
        title: `${VENUES[conn.venue].name}: filled`,
        text: [summary],
      })
    }
  }

  /**
   * Money moved in or out of a connected wallet (Nansen's alert on the user's
   * own address). Logged once per transfer, then shown like any alert, unless
   * the user turned wallet moves off or muted alerts.
   */
  async walletMoved(conn: ConnectionRow, move: WalletMove): Promise<void> {
    const since = new Date(Date.now() - WALLET_MOVE_DEDUPE_MS)
    const seen = await recentAlertKeys(this.userId, since).catch(() => new Map<string, number>())
    if (seen.has(move.key)) return
    // The engine may not be running (no glasses or website open): read the user's own settings.
    if (!this.running) this.setPrefs(await getAlertPrefs(this.userId))
    const words = walletMoveWords(move)
    const muted = this.mutedUntil() !== null
    await logActivity({
      userId: this.userId,
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      kind: 'alert',
      status: muted ? 'muted' : 'done',
      summary: words.summary,
      detail: { rule: 'walletMove', key: move.key, move },
    }).catch(() => {})
    hub.publishActivity(this.userId)
    if (!this.prefs.settings.alerts.walletMoves.on || this.readOnly) return
    this.notify(
      { title: VENUES[conn.venue].name, mode: conn.mode, lines: words.lines, summary: words.summary },
      [muteAction()],
    )
  }

  /** One value point per app per bucket, for the history chart. */
  private record(snapshot: AccountSnapshot): void {
    if (snapshot.accountValueUsd === null) return
    const bucket = Math.floor(Date.now() / HISTORY.recordEveryMs) * HISTORY.recordEveryMs
    if (this.recordedBucket.get(snapshot.connectionId) === bucket) return
    this.recordedBucket.set(snapshot.connectionId, bucket)
    void recordValue({
      connectionId: snapshot.connectionId,
      at: bucket,
      valueUsd: snapshot.accountValueUsd,
      pnlUsd: openPnl(snapshot),
    }).catch((error) => console.warn(`[history] record failed: ${String(error).slice(0, 100)}`))
  }

  private stopAll(): void {
    this.running = false
    this.stopWatchFeeds()
    for (const { watch } of this.watches.values()) watch?.stop()
    for (const h of this.health.values()) if (h.confirm) clearTimeout(h.confirm)
    this.watches.clear()
    this.snapshots.clear()
    this.health.clear()
    for (const timer of [this.deckTimer, this.portfolioTimer]) if (timer) clearTimeout(timer)
    this.deckTimer = null
    this.portfolioTimer = null
  }

  // ── Pushes ─────────────────────────────────────────────────────────────

  /** Structure = which positions exist and their stops; anything else is a price tick. */
  private structure(): string {
    return [...this.snapshots.values()]
      .flatMap((s) => s.positions.map((p) => `${p.connectionId}:${p.instrument}:${p.side}:${p.stopPrice}`))
      .sort()
      .join('|')
  }

  private scheduleDeckPush(): void {
    if (this.sinks.size === 0) return
    const structure = this.structure()
    if (structure !== this.lastStructure) {
      this.lastStructure = structure
      this.pushDeckNow()
      return
    }
    if (this.deckTimer) return
    const wait = Math.max(0, DECK.priceUpdateThrottleMs - (Date.now() - this.lastDeckAt))
    this.deckTimer = setTimeout(() => this.pushDeckNow(), wait)
  }

  private pushDeckNow(): void {
    if (this.deckTimer) clearTimeout(this.deckTimer)
    this.deckTimer = null
    this.lastDeckAt = Date.now()
    for (const sink of this.sinks) sink.pushDeck(this.deckFor(sink))
  }

  /** A dashboard just opened: send it the portfolio as soon as there is one. */
  viewerJoined(): void {
    if (this.running && this.watches.size > 0) this.schedulePortfolio()
  }

  private schedulePortfolio(): void {
    if (!hub.hasMirrors(this.userId) || this.portfolioTimer) return
    const wait = Math.max(0, LIVE.portfolioPushMs - (Date.now() - this.lastPortfolioAt))
    this.portfolioTimer = setTimeout(() => this.pushPortfolioNow(), wait)
  }

  private pushPortfolioNow(): void {
    if (this.portfolioTimer) clearTimeout(this.portfolioTimer)
    this.portfolioTimer = null
    if (!hub.hasMirrors(this.userId)) return
    this.lastPortfolioAt = Date.now()
    const portfolio = this.portfolio()
    hub.publishPortfolio(this.userId, portfolio)
    if (this.readOnly) hub.publishDeck(this.userId, this.previewDeck())
    hub.publishSummary(this.userId, {
      pnlUsd: portfolio.totals.pnlUsd,
      positions: portfolio.totals.positions + portfolio.totals.predictions,
      apps: portfolio.totals.apps,
      valueUsd: portfolio.totals.valueUsd,
      at: portfolio.asOf,
    })
  }
}

/** What a stream depends on: changing the key or venue settings restarts it. */
function fingerprint(conn: ConnectionRow): string {
  return `${conn.secretId ?? ''}|${JSON.stringify(conn.meta)}`
}

/** Open (unrealised) PnL across a snapshot's positions and bets. */
export function openPnl(s: AccountSnapshot | undefined): number {
  if (!s) return 0
  return (
    s.positions.reduce((sum, p) => sum + p.unrealizedPnlUsd, 0) +
    (s.predictions ?? []).reduce((sum, p) => sum + p.pnlUsd, 0)
  )
}

const registry = new Map<string, UserLive>()

// Calls change outside the engine (the bot, the tracker): refresh that person's glasses.
callEvents.on('changed', ({ userId, arrived }) => {
  void registry
    .get(userId)
    ?.callsChanged(arrived)
    .catch(() => {})
})

export function liveFor(userId: string): UserLive {
  let live = registry.get(userId)
  if (!live) {
    live = new UserLive(userId)
    registry.set(userId, live)
  }
  return live
}

/** The user's engine if one exists, without creating it. */
export function peekLive(userId: string): UserLive | undefined {
  return registry.get(userId)
}
