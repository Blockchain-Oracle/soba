import {
  type Card,
  type CardActionVariant,
  type CardEntry,
  type Gesture,
  GLASSES_TIMING,
  GLYPH,
  type GlassView,
  LENS,
  type LensActivity,
  lensFixLine,
  SETUP_TRY_ACTION,
  type ShortcutSummary,
} from '@soba/core'
import {
  actionsView,
  cardView,
  confirmView,
  exactQty,
  fitFirst,
  formatUsd,
  modeLabel,
  resultView,
  reviewFits,
  sendingView,
  type ViewContext,
  voiceView,
} from './index'
import {
  arcLayout,
  awayLayout,
  callLayout,
  checklistLayout,
  codeLayout,
  detailLayout,
  frameLayout,
  homeLayout,
  legendLayout,
  listLayout,
  panelsLayout,
  pulseLayout,
  reviewLayout,
  stripLayout,
  swapLayout,
  voiceLayout,
  withLayout,
} from './lens3-screens'
import {
  type ActivityEntry,
  activityView,
  alertChoices,
  alertView,
  appsOf,
  appView,
  awayView,
  closedFrame,
  detailView,
  entryId,
  fillsView,
  groupCardView,
  HELP_PAGES,
  helpView,
  homeEntries,
  homeView,
  isPending,
  isProposal,
  listView,
  type MoreItem,
  moreView,
  recordChoice,
  recordView,
  signedCompactUsd,
} from './screens'

/**
 * The lens's navigation, shared: the glasses plugin runs it, and the website's
 * homepage's lens runs the very same one.
 *
 * Navigation runs entirely on the plugin so it feels instant: swiping,
 * opening actions and the read-back never wait for the network. Only the final
 * tap on a read-back goes to the server, and "Sending" appears before it answers.
 *
 * Built to the final lens spec (context/qa/lens-ux-review/final-spec.md):
 *
 *   - A return stack. Every screen opened from another remembers it, with its
 *     selection: Double-tap always goes back to the real caller. Home is the
 *     root; Double-tap there asks the OS to exit.
 *   - Lists stop at their ends; nothing wraps.
 *   - Selections are stable ids, so a re-rank never moves the pointer to
 *     another holding.
 *   - Frames (a shortcut's proposal, a notice) take over only on a passive
 *     screen; during a review, Sending, a Result, voice or another frame they
 *     wait. Fills batch, wait for two idle seconds and a minute's cooldown.
 *     Closing a frame never drains the next one: requests still pending stay
 *     in Activity with their deadlines.
 *   - A read-back freezes what it shows and sends those terms with the tap; if
 *     the server finds them changed it sends a new review, readable a second
 *     before it can be approved.
 */

/** Where Back from a holding's Detail goes, as its hint says. */
type Back = 'home' | 'back'

/** What opened a read-back, so Back and Result know where to return. */
type Origin = 'deck' | 'frame' | 'menu' | 'voice' | 'notice'

type Screen =
  /** A deck without a session card (not linked yet): plain cards. */
  | { k: 'cards'; index: number }
  | { k: 'home'; id?: string; index: number }
  /** One app's home: its reason or New trade, its holdings, Orders, History. */
  | { k: 'app'; card: string; index: number; id?: string }
  /** What needs the wearer, across apps; each row opens its fix. */
  | { k: 'needs'; index: number; id?: string }
  /** A short list of cards to pick from (New trade's coins, New bet's markets). */
  | { k: 'pick'; title: string; ids: string[]; index: number; id?: string }
  /** New trade from the menu with several apps that can trade: which one. */
  | { k: 'choose'; index: number; id?: string }
  /** A holding opened; swipes move among `ids` (its app's holdings), or every holding. */
  | { k: 'detail'; id: string; index: number; back: Back; ids?: string[] }
  | { k: 'more'; sel: number; key?: string }
  | { k: 'group'; key: string; index: number; id?: string }
  /** Activity, or one app's History (`app`: its connection id). */
  | { k: 'activity'; id?: string; index: number; app?: string }
  /** An Activity record, frozen as opened: a batch that regroups underneath never changes it. */
  | { k: 'record'; item: LensActivity }
  | { k: 'fills'; item: LensActivity; sel: number }
  | { k: 'help'; page: number }
  /** More → Shortcuts: the account's shortcuts, on or off, each with its rule. */
  | { k: 'shortcuts'; index: number; id?: string }
  /** More → Apps: every app in one strip, its state under its mark; Tap opens one. */
  | { k: 'apps'; index: number; id?: string }
  /** More → Accounts: one app's money and what's open in it, as panels; swipe for the next app. */
  | { k: 'accounts'; index: number; id?: string }
  /** More → Today: the day's P/L as it went. */
  | { k: 'today' }
  /** A card's actions. Deck cards are looked up live; a notice's card is kept as it came. */
  | { k: 'actions'; card: Card; live: boolean; sel: number; id?: string }
  /**
   * A read-back: the card as it was when opened (its terms frozen). `since`:
   * when a changed review was drawn (0 until the renderer says so).
   */
  | {
      k: 'review'
      card: Card
      actionId: string
      origin: Origin
      changed?: boolean
      since: number
      /** A spoken "yes" started the countdown at this time: it sends at `LENS.voiceYesMs`. */
      yesAt?: number
    }
  | { k: 'sending'; card: Card; actionId: string; requestId: string; origin: Origin }
  | { k: 'result'; card: Card; requestId?: string }
  /**
   * A proposal or notice over the lens. `since`: when it was drawn (0 until the
   * renderer says so; its one-second guard counts from there). `fills`: the
   * fill notices this batch frame stands for.
   */
  | { k: 'frame'; card: Card; sel: number; since: number; fills?: Card[] }
  /** Anything else over the lens: a call, a spoken answer, a receipt from the phone. */
  | { k: 'notice'; card: Card }
  | { k: 'voice'; phase: 'listening' | 'thinking'; text: string; how: 'hold' | 'tap' }
  | { k: 'away'; items: LensActivity[] }

/** Screens a frame may take over (final spec, "What interrupts when"). */
const PASSIVE = new Set<Screen['k']>([
  'home',
  'app',
  'needs',
  'pick',
  'choose',
  'detail',
  'more',
  'group',
  'activity',
  'cards',
  'shortcuts',
  'apps',
  'accounts',
  'today',
])

/** A holding: it opens as Detail, with its chart and its risk in words. */
const isHolding = (card: Card) => card.kind === 'position' || card.kind === 'prediction'

/** An app's "New trade" (or why it can't trade: its reason row) for the menu's New trade. */
const tradeEntry = (app: Card): CardEntry | undefined =>
  app.entries?.find((e) => e.id.startsWith('new:')) ??
  // Coinbase's Buy or sell and a wallet's Swap are its trade.
  app.entries?.find((e) => e.id.startsWith('spot:') || e.id.startsWith('swap:')) ??
  app.entries?.find((e) => e.id.startsWith('off:'))

interface Group {
  key: string
  label: string
  cards: Card[]
}

/** Cards that live in More, by what they are. */
function groupsOf(deck: Card[]): Group[] {
  // A card an app owns (its holdings, coins, orders, swaps) lives in that app's home.
  const of = (test: (c: Card) => boolean) => deck.filter((c) => !c.app && !isHolding(c) && test(c))
  const glasses = of((c) => c.id === 'device')
  return [
    // Watched prices and bets first, then the market context cards.
    {
      key: 'watch',
      label: 'Watchlist',
      cards: [...of((c) => c.kind === 'watch'), ...of((c) => c.kind === 'market')],
    },
    { key: 'calls', label: 'Trade calls', cards: of((c) => c.kind === 'call') },
    { key: 'earn', label: 'Earn', cards: of((c) => c.id === 'earn') },
    { key: 'glasses', label: 'Glasses', cards: glasses },
  ].filter((g) => g.cards.length > 0 || g.key === 'watch')
}

/** An action and its other sizes, lower to higher, as the read-back swipes through them. */
function sizesOf(
  card: Card,
  actionId: string,
): { options: CardActionVariant[]; index: number; unit?: string } | null {
  for (const action of card.actions) {
    const { variants = [], unit, lower = 0, ...main } = action
    const options = [...variants.slice(0, lower), main, ...variants.slice(lower)]
    const index = options.findIndex((o) => o.id === actionId)
    if (index >= 0) return { options, index, unit }
  }
  return null
}

/** Lists stop at their ends. */
const clamp = (i: number, n: number) => Math.max(0, Math.min(n - 1, i))

/** A frame or changed review drawn at `since` has been readable long enough for a tap. */
const guardPassed = (since: number) => since > 0 && Date.now() - since >= LENS.alertGuardMs

/** Fills waiting for one batch frame, at most (the oldest go first). */
const MAX_WAITING_FILLS = 500
/** Fill ids remembered as acknowledged, at most. */
const MAX_ACKNOWLEDGED = 2_000
/** Timed-out sends whose late answer is still awaited, at most. */
const MAX_UNANSWERED = 20

/** Fills are notices the server marks by id. */
const isFill = (card: Card) => card.id.startsWith('fill:')

/** Risk notices inside the liquidation warning outrank proposals; proposals outrank the rest. */
const urgency = (card: Card) => (card.icon === 'warning' && !isProposal(card) ? 0 : isProposal(card) ? 1 : 2)

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

export interface NavigatorEffects {
  /** Send a reviewed action with its terms. False when it couldn't be sent (offline): nothing went out. */
  act: (cardId: string, actionId: string, requestId: string, terms?: string) => boolean
  exit: () => void
  changed: () => void
  /** The wearer has seen Activity up to this time (the plugin remembers it). */
  seen?: (at: number) => void
  /** A shortcut's proposal was skipped (its card's `skip` id): the server records it as skipped. */
  skip?: (actionId: string) => void
  /** The list reached its end: ask for the page after this cursor (the server's own). */
  older?: (cursor: string) => void
}

export class Navigator {
  private deck: Card[] = []
  private stack: Screen[] = [{ k: 'home', index: 0 }]
  private activity: LensActivity[] = []
  /** The account's shortcuts, as the phone page lists them. */
  private shortcuts: ShortcutSummary[] = []
  private activityMore = false
  /** Where the next older page starts, as the server gave it. */
  private activityCursor: string | undefined = undefined
  /** Older pages were loaded: a fresh first page keeps them below it. */
  private olderLoaded = false
  private activityLoading = false
  private awayDone = false
  private awayPending: LensActivity[] | null = null
  /** Automatic frames waiting for a passive screen, most urgent first. */
  private waiting: Card[] = []
  /** Fill notices waiting to show as one batch. */
  private fillsWaiting: Card[] = []
  /** Plain interrupts that arrived while sending or talking: shown once the lens is on a passive screen. */
  private heldPlain: { card: Card; open?: string; origin: Origin }[] = []
  /** Every live proposal by card id, so Activity can open its frame while it lasts. */
  private proposals = new Map<string, Card>()
  private expiryTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private lastInputAt = 0
  private frameClosedAt = 0
  private fillClosedAt = 0
  private pumpTimer: ReturnType<typeof setTimeout> | null = null
  private resetTimer: ReturnType<typeof setTimeout> | null = null
  private settleTimer: ReturnType<typeof setTimeout> | null = null
  private sendTimer: ReturnType<typeof setTimeout> | null = null
  /** The spoken-yes countdown on the read-back in front. */
  private yesTimer: ReturnType<typeof setTimeout> | null = null
  /** Fills a closed frame stood for: never shown again. */
  private acknowledged = new Set<string>()
  /** The OS owns the lens (its menu or exit dialog): nothing new takes over until it's back. */
  private overlayOpen = false
  /** The review in front can't show its terms whole: its Tap sends nothing. */
  private unsafeReview = false
  /** The last view built and the screen it was built for: only a full draw of exactly that counts. */
  private built: { top: Screen; view: GlassView } | null = null
  /** Sends that timed out on "Status unknown": their real answer still reaches the wearer. */
  private unanswered = new Set<string>()

  /** When this glasses session began: the first page drawn. */
  private sessionFrom: number | undefined

  constructor(private readonly effects: NavigatorEffects) {}

  // ── What's where ──────────────────────────────────────────────────────────

  private get top(): Screen {
    return this.stack[this.stack.length - 1] ?? { k: 'home', index: 0 }
  }

  /** Lens 2.0 needs the session card at the head of the deck; a setup deck is plain cards. */
  private get organised(): boolean {
    return this.deck[0]?.kind === 'session'
  }

  private get mode(): string {
    const session = this.deck.find((card) => card.kind === 'session')
    return modeLabel(session?.mode, session?.trying)
  }

  /** Every holding, riskiest first as the server sends them. */
  private get holdings(): Card[] {
    return this.deck.filter(isHolding)
  }

  /** The holdings an app's home lists, in its order (Detail swipes among them). */
  private holdingIds(app: Card | undefined): string[] | undefined {
    if (!app) return undefined
    return (app.entries ?? []).flatMap((e) => {
      const card = e.go?.to === 'card' ? this.card(e.go.id) : undefined
      return card && isHolding(card) ? [card.id] : []
    })
  }

  /** What Detail swipes through: the opener's list when it has one, else every holding. */
  private siblings(top: Extract<Screen, { k: 'detail' }>): Card[] {
    const ids = top.ids?.filter((id) => this.card(id))
    return ids?.length ? ids.flatMap((id) => this.card(id) ?? []) : this.holdings
  }

  /** The apps that can start a trade now, for New trade from the menu. */
  /** Apps with their money on the card (More ▸ Accounts). */
  private accountApps(): Card[] {
    return appsOf(this.deck).filter((a) => (a.facts?.length ?? 0) >= 4)
  }

  private tradeApps(): Card[] {
    return appsOf(this.deck).filter((a) =>
      a.entries?.some((e) => e.id.startsWith('new:') || e.id.startsWith('spot:') || e.id.startsWith('swap:')),
    )
  }

  private moreItems(): (MoreItem & { group?: Group })[] {
    const groups = groupsOf(this.deck).filter((g) => g.key !== 'watch')
    const head = groups.filter((g) => g.key !== 'glasses')
    const glasses = groups.find((g) => g.key === 'glasses')
    const apps = appsOf(this.deck)
    const session = this.deck.find((c) => c.kind === 'session')
    return [
      // Lens 3.0 (48 §More): Apps, Today and Accounts first, then the groups, Shortcuts, Glasses, help.
      ...(apps.length ? [{ key: 'apps', label: 'Apps' }] : []),
      ...(session?.day ? [{ key: 'today', label: 'Today' }] : []),
      ...(apps.some((a) => a.facts?.length) ? [{ key: 'accounts', label: 'Accounts' }] : []),
      ...head.map((g) => ({ key: g.key, label: g.label, group: g })),
      ...(this.shortcuts.length ? [{ key: 'shortcuts', label: 'Shortcuts' }] : []),
      ...(glasses ? [{ key: glasses.key, label: glasses.label, group: glasses }] : []),
      { key: 'help', label: 'How to use' },
    ]
  }

  /** What the Even menu's switches say now: Pause or Resume, Practice or Real. */
  menuState(): { paused: boolean; mode?: 'live' | 'test' } {
    const session = this.deck.find((card) => card.kind === 'session')
    return { paused: Boolean(session?.actions.length), mode: session?.mode }
  }

  /** The Activity list as it reads: requests still pending first (soonest deadline), then the rest, newest first. */
  private activityEntries(app?: string): ActivityEntry[] {
    const now = Date.now()
    const mine = app ? this.activity.filter((a) => a.app === app) : this.activity
    const pending = mine
      .filter((a) => isPending(a, now))
      .sort((a, b) => (a.proposal?.expiresAt ?? 0) - (b.proposal?.expiresAt ?? 0))
    const rest = mine.filter((a) => !isPending(a, now))
    const entries: ActivityEntry[] = [...pending, ...rest].map((item) => ({ k: 'event', item }))
    return this.activityMore ? [...entries, { k: 'older' }] : entries
  }

  private card(id: string): Card | undefined {
    return this.deck.find((c) => c.id === id)
  }

  /** True once any deck (live or cached) has been shown. */
  hasDeck(): boolean {
    return this.deck.length > 0
  }

  /** Drop private views, pending reviews and deferred frames when this device changes account. */
  forgetAccount(): void {
    for (const timer of [this.pumpTimer, this.resetTimer, this.settleTimer, this.sendTimer, this.yesTimer]) {
      if (timer) clearTimeout(timer)
    }
    this.pumpTimer = this.resetTimer = this.settleTimer = this.sendTimer = this.yesTimer = null
    for (const timer of this.expiryTimers.values()) clearTimeout(timer)
    this.expiryTimers.clear()
    this.proposals.clear()
    this.acknowledged.clear()
    this.unanswered.clear()
    this.activity = []
    this.activityMore = this.activityLoading = this.olderLoaded = this.awayDone = false
    this.activityCursor = undefined
    this.awayPending = null
    this.waiting = []
    this.fillsWaiting = []
    this.heldPlain = []
    this.built = null
    this.unsafeReview = false
    this.lastInputAt = this.frameClosedAt = this.fillClosedAt = 0
    this.setDeck([])
  }

  setDeck(cards: Card[]): void {
    const wasOrganised = this.organised
    const before = this.deck.find((c) => c.kind === 'session')?.mode
    this.deck = cards
    const after = this.deck.find((c) => c.kind === 'session')?.mode
    if (wasOrganised && this.organised && before && after && before !== after) {
      // Real ⇄ Practice: nothing reviewed on the other network can be sent. Home, and say so.
      const home = { k: 'home' as const, index: 0, id: entryId(homeEntries(this.deck)[0]) }
      const reviewing = this.stack.some((s) => s.k === 'review' || s.k === 'actions')
      // A send already on its way finishes in front; under it there is only Home, so Back never
      // lands on the other network's review.
      if (this.top.k === 'sending') this.stack = [home, this.top]
      else this.stack = [home]
      if (reviewing && this.top.k !== 'sending')
        this.push({
          k: 'notice',
          card: {
            id: `switched:${after}`,
            kind: 'notice',
            title: `Switched to ${modeLabel(after)}`,
            mode: after,
            body: [
              { text: 'Nothing was sent', tone: 'bright' },
              { text: `You're on ${modeLabel(after)} now`, tone: 'normal' },
            ],
            actions: [],
          },
        })
      this.emit()
      return
    }
    if (!this.organised) {
      const index = this.stack[0]?.k === 'cards' ? this.stack[0].index : 0
      this.stack = [{ k: 'cards', index: clamp(index, cards.length) }]
    } else if (!wasOrganised) {
      this.stack = [{ k: 'home', index: 0, id: entryId(homeEntries(this.deck)[0]) }]
    } else {
      this.keepPlaces()
    }
    this.emit()
  }

  /**
   * After a new deck: every screen stays on the same holding if it's still
   * there. A holding that went away takes its actions and any review of it
   * with it (an old review is never sent against another holding); its Detail
   * moves to the neighbour in its place.
   */
  private keepPlaces(): void {
    const entries = homeEntries(this.deck)
    const kept: Screen[] = []
    for (const s of this.stack) {
      if (s.k === 'home') {
        const at = s.id ? entries.findIndex((e) => entryId(e) === s.id) : -1
        const index = at >= 0 ? at : clamp(s.index, entries.length)
        kept.push({ k: 'home', id: entryId(entries[index]), index })
      } else if (s.k === 'detail') {
        const rows = this.siblings(s)
        const at = rows.findIndex((c) => c.id === s.id)
        if (at >= 0) kept.push({ ...s, index: at })
        else if (rows.length) {
          const index = clamp(s.index, rows.length)
          kept.push({ ...s, id: rows[index]!.id, index })
        }
      } else if (s.k === 'app') {
        // The app is gone (disconnected, or the other network): its home goes with it.
        const app = this.card(s.card)
        const list = app?.entries ?? []
        if (app) {
          const at = s.id ? list.findIndex((e) => e.id === s.id) : -1
          const index = at >= 0 ? at : clamp(s.index, list.length)
          kept.push({ ...s, index, id: list[index]?.id })
        }
      } else if (s.k === 'needs') {
        const list = this.card('needs')?.entries ?? []
        if (list.length) {
          const at = s.id ? list.findIndex((e) => e.id === s.id) : -1
          const index = at >= 0 ? at : clamp(s.index, list.length)
          kept.push({ ...s, index, id: list[index]?.id })
        }
      } else if (s.k === 'pick') {
        const ids = s.ids.filter((id) => this.card(id))
        if (ids.length) {
          const at = s.id ? ids.indexOf(s.id) : -1
          const index = at >= 0 ? at : clamp(s.index, ids.length)
          kept.push({ ...s, index, id: ids[index] })
        }
      } else if (s.k === 'choose') {
        const apps = this.tradeApps()
        if (apps.length) {
          const at = s.id ? apps.findIndex((a) => a.id === s.id) : -1
          const index = at >= 0 ? at : clamp(s.index, apps.length)
          kept.push({ ...s, index, id: apps[index]?.id })
        }
      } else if (s.k === 'group') {
        const group = groupsOf(this.deck).find((g) => g.key === s.key)
        if (group?.cards.length) {
          const at = s.id ? group.cards.findIndex((c) => c.id === s.id) : -1
          const index = at >= 0 ? at : clamp(s.index, group.cards.length)
          kept.push({ ...s, index, id: group.cards[index]?.id })
        }
      } else if (s.k === 'more') {
        const items = this.moreItems()
        const at = s.key ? items.findIndex((i) => i.key === s.key) : -1
        kept.push({ ...s, sel: at >= 0 ? at : clamp(s.sel, items.length) })
      } else if (s.k === 'actions' && s.live) {
        const card = this.card(s.card.id)
        if (card?.actions.length) {
          const at = s.id ? card.actions.findIndex((a) => a.id === s.id) : -1
          const sel = at >= 0 ? at : clamp(s.sel, card.actions.length)
          kept.push({ ...s, card, sel, id: card.actions[sel]?.id })
        }
      } else if (s.k === 'review' && s.origin === 'deck') {
        // The holding is gone: its review goes with it.
        if (this.card(s.card.id)) kept.push(s)
      } else kept.push(s)
    }
    this.stack = kept.length ? kept : [{ k: 'home', index: 0 }]
  }

  // ── Moving around ─────────────────────────────────────────────────────────

  private push(screen: Screen): void {
    this.stack.push(screen)
    if (screen.k === 'frame') this.armReset()
  }

  /** Back: to the real caller, as it was. */
  private pop(): void {
    if (this.stack.length > 1) this.stack.pop()
    const top = this.top
    if (top.k === 'frame') {
      this.stack[this.stack.length - 1] = { ...top, sel: 0, since: 0 }
      this.armReset()
    }
  }

  /** Swap the top screen for another (Sending → Result, a list → its record). */
  private replaceTop(screen: Screen): void {
    this.stack[this.stack.length - 1] = screen
    if (screen.k === 'frame') this.armReset()
  }

  /** Menu → Home: the root, nothing over it. */
  goHome(): void {
    if (!this.organised || this.top.k === 'sending') return
    // A proposal on the lens isn't skipped by leaving it: it stays in Activity with its deadline.
    if (this.stack.some((s) => s.k === 'frame')) this.frameClosedAt = Date.now()
    this.waiting = []
    this.stack = [{ k: 'home', index: 0, id: entryId(homeEntries(this.deck)[0]) }]
    this.emit()
  }

  /** Menu → Activity: over whatever shows now (Back returns to it). */
  showActivity(): void {
    if (!this.organised || this.top.k === 'sending') return
    this.openActivity()
    this.emit()
  }

  /**
   * The account's shortcuts (the same list the phone page switches): More →
   * Shortcuts shows them. A list on the lens keeps its place; emptied, it closes.
   */
  setShortcuts(items: ShortcutSummary[]): void {
    this.shortcuts = items
    const top = this.top
    if (top.k === 'shortcuts') {
      if (!items.length) this.pop()
      else {
        const at = top.id ? items.findIndex((item) => item.id === top.id) : -1
        const index = at >= 0 ? at : clamp(top.index, items.length)
        this.replaceTop({ k: 'shortcuts', index, id: items[index]?.id })
      }
      this.emit()
    } else if (top.k === 'more') this.emit()
  }

  /** Menu → How to use: the three help pages, over the current screen. */
  showHelp(): void {
    if (this.top.k === 'sending') return
    this.push({ k: 'help', page: 0 })
    this.emit()
  }

  private openActivity(app?: string): void {
    const first = this.activityEntries(app)[0]
    this.push({ k: 'activity', index: 0, id: first?.k === 'event' ? first.item.id : undefined, app })
    this.markSeen()
  }

  /**
   * Menu → New trade: the coins of the app in view, or of the only app that
   * can trade; with several, which app first. An app that can't trade says why.
   */
  newTrade(): void {
    if (!this.organised || this.top.k === 'sending') return
    const apps = appsOf(this.deck)
    const inView = [...this.stack]
      .reverse()
      .map((s) =>
        s.k === 'app'
          ? s.card
          : s.k === 'pick'
            ? this.card(s.ids[0] ?? '')?.app && `app:${this.card(s.ids[0] ?? '')?.app}`
            : s.k === 'detail'
              ? this.card(s.id)?.app && `app:${this.card(s.id)?.app}`
              : undefined,
      )
      .find((id): id is string => Boolean(id))
    const tradeable = this.tradeApps()
    const viewed = inView ? apps.find((a) => a.id === inView) : undefined
    // The app on screen when it trades (or says why it can't); else the only app, or the only one that trades.
    const target = [
      viewed,
      apps.length === 1 ? apps[0] : undefined,
      tradeable.length === 1 ? tradeable[0] : undefined,
    ].find((a) => a !== undefined && tradeEntry(a) !== undefined)
    const entry = target ? tradeEntry(target) : undefined
    if (target && entry) this.go(entry, target)
    else if (tradeable.length > 1) this.push({ k: 'choose', index: 0, id: tradeable[0]?.id })
    else
      this.push({
        k: 'notice',
        card: {
          id: 'no-trade',
          kind: 'notice',
          title: 'New trade',
          body: apps.length
            ? [
                { text: 'No app here can open a trade now', tone: 'bright' },
                ...apps
                  .slice(0, 3)
                  .map((a) => ({ text: `${a.title} · ${a.off ?? 'no trading'}`, tone: 'normal' as const })),
              ]
            : [
                { text: 'No app connected here', tone: 'bright' },
                { text: 'Connect one on the website', tone: 'normal' },
              ],
          actions: [],
        },
      })
    this.emit()
  }

  /**
   * A list row's Tap: a holding's Detail (swipes stay in its app), a card's
   * actions, straight to a review, a list of coins, this app's History, or a
   * few words on what to do. False when the row only informs.
   */
  private go(entry: CardEntry, owner?: Card, from: 'home' | 'list' = 'list'): boolean {
    const go = entry.go
    if (!go) return false
    switch (go.to) {
      case 'card': {
        const card = this.card(go.id)
        if (!card) return false
        if (isHolding(card)) {
          const ids = owner?.kind === 'app' ? this.holdingIds(owner) : undefined
          const list = ids ?? this.holdings.map((c) => c.id)
          this.push({
            k: 'detail',
            id: card.id,
            index: Math.max(0, list.indexOf(card.id)),
            back: from === 'home' ? 'home' : 'back',
            ids,
          })
          return true
        }
        if (this.open(card, 'deck', true)) return true
        this.push({ k: 'notice', card })
        return true
      }
      case 'action': {
        const card = this.card(go.card)
        if (!card || !sizesOf(card, go.action)) return false
        if (this.blockedAction(card, go.action)) return true
        this.push({ k: 'review', card, actionId: go.action, origin: 'deck', since: 0 })
        return true
      }
      case 'pick': {
        const ids = go.ids.filter((id) => this.card(id))
        if (!ids.length) return false
        this.push({ k: 'pick', title: go.title, ids, index: 0, id: ids[0] })
        return true
      }
      case 'history':
        this.openActivity(go.app)
        return true
      case 'say':
        this.push({
          k: 'notice',
          card: {
            id: `say:${entry.id}`,
            kind: 'notice',
            title: go.title,
            mode: owner?.mode,
            body: go.lines.map((text, i) => ({
              text,
              tone: i === 0 ? ('bright' as const) : ('normal' as const),
            })),
            actions: [],
          },
        })
        return true
    }
  }

  // ── Things arriving ───────────────────────────────────────────────────────

  /**
   * Something over the deck. Alerts and calls are frames: they wait for a
   * passive screen. `open` goes straight to that action's read-back (a spoken
   * trade, a menu item); `voice` marks the card that ends a spoken command.
   */
  showInterrupt(card: Card, opts: { open?: string; voice?: boolean } = {}): void {
    const top = this.top
    if (opts.voice) {
      // The wearer cancelled that command already: its late answer is dropped.
      if (top.k !== 'voice') return
      this.stack.pop()
      this.openOver(card, opts.open, 'voice')
      this.emit()
      return
    }
    if (opts.open) {
      if (top.k === 'sending' || top.k === 'voice')
        this.heldPlain.push({ card, open: opts.open, origin: 'menu' })
      else this.openOver(card, opts.open, 'menu')
      this.emit()
      return
    }
    if (card.kind === 'alert' || card.kind === 'call') {
      this.arrive(card)
      this.emit()
      return
    }
    // A receipt or notice from elsewhere never covers a review, a Result or another frame: it waits.
    if (!PASSIVE.has(top.k) || this.overlayOpen) this.heldPlain.push({ card, origin: 'notice' })
    else this.push({ k: 'notice', card })
    this.emit()
  }

  /** A card with one action to review now, or a notice to read. */
  private openOver(card: Card, open: string | undefined, origin: Origin): void {
    if (open && this.blockedAction(card, open)) return
    if (open && sizesOf(card, open)) this.push({ k: 'review', card, actionId: open, origin, since: 0 })
    else this.push({ k: 'notice', card })
  }

  /** An automatic frame: it waits its turn, by urgency, and shows only on a passive screen. */
  private arrive(card: Card): void {
    // The same request again (a reconnect, a new version): it replaces the one already here.
    const shown = this.stack.findIndex((s) => s.k === 'frame' && s.card.id === card.id)
    if (shown >= 0) {
      const frame = this.stack[shown] as Extract<Screen, { k: 'frame' }>
      if (frame.card.status === undefined) this.stack[shown] = { ...frame, card }
      if (isProposal(card)) this.proposals.set(card.id, card)
      return
    }
    this.waiting = this.waiting.filter((c) => c.id !== card.id)
    if (isProposal(card)) {
      this.proposals.set(card.id, card)
      if (card.expiresAt !== undefined) {
        const old = this.expiryTimers.get(card.id)
        if (old) clearTimeout(old)
        this.expiryTimers.set(
          card.id,
          setTimeout(() => this.close(card.id, 'expired'), Math.max(0, card.expiresAt - Date.now())),
        )
      }
    }
    if (isFill(card)) {
      // A fill already shown (Done) never comes back; one already waiting isn't counted twice.
      // A replay (a reconnect) of one on the lens now, in a batch, isn't new either.
      const showing = this.stack.some((s) => s.k === 'frame' && s.fills?.some((f) => f.id === card.id))
      if (showing || this.acknowledged.has(card.id) || this.fillsWaiting.some((c) => c.id === card.id)) return
      // One batch at most: a newer fill joins it. A different network's fills start over.
      if (this.fillsWaiting[0]?.mode !== card.mode) this.fillsWaiting = []
      this.fillsWaiting.push(card)
      if (this.fillsWaiting.length > MAX_WAITING_FILLS) this.fillsWaiting.splice(0, 1)
      return
    }
    const at = this.waiting.findIndex((c) => urgency(c) > urgency(card))
    this.waiting.splice(at < 0 ? this.waiting.length : at, 0, card)
  }

  /**
   * Show what's waiting, if the lens is free for it: the wearer on a passive
   * screen, and the screen under the last frame shown for a moment. Fills also
   * wait for two seconds without input and a minute since the last fill frame.
   */
  private pump(): void {
    if (this.pumpTimer) clearTimeout(this.pumpTimer)
    this.pumpTimer = null
    if (!this.organised || this.overlayOpen) return
    const top = this.top
    if (this.awayPending && top.k === 'home') {
      this.push({ k: 'away', items: this.awayPending })
      this.awayPending = null
      return
    }
    if (!PASSIVE.has(top.k)) return
    const held = this.heldPlain.shift()
    if (held) {
      this.openOver(held.card, held.open, held.origin)
      return
    }
    const now = Date.now()
    const free = this.frameClosedAt + LENS.callerHoldMs
    if (now < free) {
      this.wake(free)
      return
    }
    while (this.waiting.length) {
      const card = this.waiting.shift()!
      if (isProposal(card) && card.expiresAt !== undefined && card.expiresAt <= now) continue
      // A Telegram call that can be copied is a frame, Skip first (Review opens its copies);
      // one that can't is a notice to read.
      if (card.kind === 'call' && alertChoices(card)[0] !== 'Skip this call') this.push({ k: 'notice', card })
      else this.push({ k: 'frame', card, sel: 0, since: 0 })
      return
    }
    if (this.fillsWaiting.length) {
      const ready = Math.max(this.lastInputAt + LENS.fillIdleMs, this.fillClosedAt + LENS.fillCooldownMs)
      if (now < ready) {
        this.wake(ready)
        return
      }
      const fills = this.fillsWaiting
      this.fillsWaiting = []
      this.push({ k: 'frame', card: fillFrame(fills, now), sel: 0, since: 0, fills })
    }
  }

  private wake(at: number): void {
    this.pumpTimer = setTimeout(
      () => {
        this.pumpTimer = null
        this.emit()
      },
      Math.max(0, at - Date.now()) + 20,
    )
  }

  /** Left alone, a frame's pointer goes back to Skip or Done. */
  private armReset(): void {
    if (this.resetTimer) clearTimeout(this.resetTimer)
    this.resetTimer = setTimeout(() => {
      this.resetTimer = null
      const top = this.top
      if (top.k === 'frame' && top.sel !== 0) {
        this.replaceTop({ ...top, sel: 0 })
        this.effects.changed()
      }
    }, LENS.alertResetMs)
  }

  /** A frame closes (Skip, Done, Back, or one of its ways out). What was waiting behind it stays in Activity. */
  private closeFrame(frame: Extract<Screen, { k: 'frame' }>): void {
    const now = Date.now()
    this.frameClosedAt = now
    if (frame.fills) {
      this.fillClosedAt = now
      // Exactly the fills this frame stood for are acknowledged: they never take over again.
      for (const fill of frame.fills) this.acknowledged.add(fill.id)
      this.fillsWaiting = this.fillsWaiting.filter((c) => !this.acknowledged.has(c.id))
      for (const oldest of this.acknowledged) {
        if (this.acknowledged.size <= MAX_ACKNOWLEDGED) break
        this.acknowledged.delete(oldest)
      }
    }
    // Done (or Skip) marks it seen: While away won't summarise it again.
    if (frame.card.asOf) this.effects.seen?.(frame.card.asOf)
    this.waiting = []
    if (this.resetTimer) clearTimeout(this.resetTimer)
    this.resetTimer = null
  }

  /**
   * A proposal ended away from its tap: it expired, or was answered elsewhere.
   * In front, its frame says so (Done first); under its review, the review
   * goes and the frame says so. Already sending, it stays: the result is on its way.
   */
  private close(cardId: string, reason: 'expired' | 'handled'): void {
    const timer = this.expiryTimers.get(cardId)
    if (timer) clearTimeout(timer)
    this.expiryTimers.delete(cardId)
    this.proposals.delete(cardId)
    this.waiting = this.waiting.filter((c) => c.id !== cardId)
    const at = this.stack.findIndex((s) => s.k === 'frame' && s.card.id === cardId)
    if (at >= 0) {
      const above = this.stack.slice(at + 1)
      if (above.some((s) => s.k === 'sending' || s.k === 'result')) return
      const frame = this.stack[at] as Extract<Screen, { k: 'frame' }>
      // Its review goes (nothing can be approved now); anything else the wearer opened over it stays.
      this.stack = [
        ...this.stack.slice(0, at),
        { k: 'frame', card: closedFrame(frame.card, reason), sel: 0, since: 0 },
        ...above.filter((s) => !(s.k === 'review' && s.origin === 'frame')),
      ]
      if (this.top.k === 'frame') this.armReset()
    }
    this.emit()
  }

  /** The server says a proposal ended (expired, or answered in Telegram). */
  withdraw(cardId: string, reason: 'expired' | 'handled' = 'handled'): void {
    this.close(cardId, reason)
  }

  /**
   * The Activity list. The first time it arrives, anything newer than `seenAt`
   * is summarised as "While away" once Home is ready.
   */
  setActivity(
    items: LensActivity[],
    seenAt: number,
    page: { more?: boolean; older?: boolean; cursor?: string } = {},
  ): void {
    if (page.older) {
      const known = new Set(this.activity.map((a) => a.id))
      this.activity = [...this.activity, ...items.filter((a) => !known.has(a.id))].sort((a, b) => b.at - a.at)
      this.activityMore = page.more ?? false
      this.activityCursor = page.cursor
      this.olderLoaded = true
    } else if (this.olderLoaded) {
      // A fresh first page over older pages already loaded: it replaces only the time it
      // covers (batches regroup there), and the older pages and their cursor stay.
      const fresh = new Set(items.map((a) => a.id))
      const reach = Math.min(...items.map((a) => Math.min(a.at, ...(a.fills ?? []).map((f) => f.at))))
      this.activity = [...items, ...this.activity.filter((a) => !fresh.has(a.id) && a.at < reach)]
    } else {
      this.activity = items
      this.activityMore = page.more ?? false
      this.activityCursor = page.cursor
    }
    this.activityLoading = false
    if (!this.awayDone) {
      this.awayDone = true
      const unseen = items.filter((n) => n.at > seenAt)
      if (unseen.length) this.awayPending = unseen
    }
    this.emit()
  }

  /**
   * The glasses are back on the wearer's face: the next Activity (the server
   * sends a fresh page) is summarised as "While away" again, from `seenAt`.
   */
  wornAgain(): void {
    this.awayDone = false
    this.emit()
  }

  private markSeen(): void {
    const newest = this.activity[0]?.at
    if (newest) this.effects.seen?.(newest)
  }

  /**
   * The renderer finished drawing the screen in front. A frame's and a changed
   * review's one-second guard counts from here, never from when it was queued.
   */
  drawn(view?: GlassView): void {
    const top = this.top
    // A draw cut short, or of a view built for a screen that has moved on since, isn't this screen.
    // (Without a view: a host that draws synchronously, like the website's lens.)
    if (view && (this.built?.view !== view || this.built.top !== top)) return
    if (top.k === 'frame' && top.since === 0) {
      this.stack[this.stack.length - 1] = { ...top, since: Date.now() }
    } else if (top.k === 'review' && top.changed && top.since === 0) {
      this.stack[this.stack.length - 1] = { ...top, since: Date.now() }
      this.armSettle()
    }
  }

  /** The OS menu or exit dialog opened (true) or closed (false): frames hold while it's open. */
  overlay(open: boolean): void {
    this.overlayOpen = open
    if (!open) this.emit()
  }

  // ── Voice ─────────────────────────────────────────────────────────────────

  /** The mic opened: the lens shows "Listening" before the server says a word. */
  voiceStart(how: 'hold' | 'tap'): void {
    this.lastInputAt = Date.now()
    this.push({ k: 'voice', phase: 'listening', text: '', how })
    this.emit()
  }

  /** The words so far, or "working it out" once the mic closed. */
  voiceHeard(phase: 'listening' | 'thinking', text?: string): void {
    const top = this.top
    if (top.k !== 'voice') return
    // Once thinking, a late "listening" caption doesn't send it back.
    const next = top.phase === 'thinking' ? 'thinking' : phase
    this.replaceTop({ ...top, phase: next, text: text ?? top.text })
    this.effects.changed()
  }

  /** Cancelled, or the server ended it without a card: back to the caller. */
  voiceEnd(): void {
    if (this.top.k !== 'voice') return
    this.stack.pop()
    this.emit()
  }

  get inVoice(): boolean {
    return this.top.k === 'voice'
  }

  /** Can a spoken command start now? Not while an action is being sent. */
  get canTalk(): boolean {
    return this.top.k !== 'sending' && this.top.k !== 'voice'
  }

  /**
   * The wearer is on a screen a frame may take over (Home, a holding, a list):
   * alerts and proposals show now. On a review, Sending, a Result, voice or a
   * frame, they wait until the wearer goes back.
   */
  get passive(): boolean {
    return PASSIVE.has(this.top.k)
  }

  /** True while the action pipeline owns the screen (no stray swipes). */
  get busy(): boolean {
    return this.top.k === 'sending'
  }

  // ── Sending ───────────────────────────────────────────────────────────────

  /**
   * The server answered a tap. `changed`: nothing went out, and `card` holds
   * the new terms to review again. Otherwise the Result replaces Sending and
   * stays until the wearer leaves; a proposal it answered is consumed.
   */
  actFinished(
    requestId: string,
    card: Card,
    status: 'done' | 'failed' | 'changed' = 'done',
    actionId?: string,
  ): void {
    const top = this.top
    const late = top.k === 'result' && top.requestId === requestId
    if (!late && (top.k !== 'sending' || top.requestId !== requestId)) {
      // The wearer left "Status unknown" before the answer came: it still reaches them, as a
      // notice once the lens is free, so they never guess whether the order went out.
      if (!this.unanswered.delete(requestId)) return
      const answer =
        status === 'changed'
          ? localResult(card, 'Not sent', ['Not sent', 'The terms changed', 'Nothing went out'])
          : card
      if (!PASSIVE.has(top.k) || this.overlayOpen) this.heldPlain.push({ card: answer, origin: 'notice' })
      else this.push({ k: 'notice', card: answer })
      this.emit()
      return
    }
    this.unanswered.delete(requestId)
    if (this.sendTimer) clearTimeout(this.sendTimer)
    this.sendTimer = null
    if (top.k === 'sending' && status === 'changed') {
      const action = actionId ?? card.actions[0]?.id
      if (!action) {
        this.showResult(top, card)
        this.emit()
        return
      }
      this.replaceTop({
        k: 'review',
        card,
        actionId: action,
        origin: top.origin,
        changed: true,
        since: 0,
      })
      // A proposal's frame under it shows the new terms too (Back lands on them, never the old ones).
      const frame = this.stack[this.stack.length - 2]
      if (top.origin === 'frame' && frame?.k === 'frame') {
        this.stack[this.stack.length - 2] = { ...frame, card: { ...card, id: frame.card.id } }
        this.proposals.set(frame.card.id, card)
      }
      this.emit()
      return
    }
    if (top.k === 'sending') this.showResult(top, card)
    else this.replaceTop({ k: 'result', card, requestId })
    this.emit()
  }

  private showResult(sending: Extract<Screen, { k: 'sending' }>, card: Card): void {
    this.stack.pop()
    // A proposal it answered is done: Back from the Result never shows it again.
    if (sending.origin === 'frame') {
      const frame = this.top
      if (frame.k === 'frame') {
        this.stack.pop()
        this.closeFrame(frame)
        this.proposals.delete(frame.card.id)
      }
    }
    this.push({ k: 'result', card, requestId: sending.requestId })
  }

  /** A changed review can't be approved until it has been on the lens a second. */
  private armSettle(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer)
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null
      this.effects.changed()
    }, LENS.alertGuardMs + 20)
  }

  // ── Gestures ──────────────────────────────────────────────────────────────

  gesture(gesture: Gesture): void {
    this.lastInputAt = Date.now()
    const step = gesture === 'down' ? 1 : gesture === 'up' ? -1 : 0
    if (gesture !== 'tap' && gesture !== 'double' && !step) return
    if (this.handle(gesture, step)) this.emit()
  }

  /** One gesture on the screen in front. True when something changed. */
  private handle(gesture: Gesture, step: number): boolean {
    const top = this.top
    switch (top.k) {
      case 'sending':
      case 'voice':
        return false
      case 'cards':
        return this.onCards(top, gesture, step)
      case 'home':
        return this.onHome(top, gesture, step)
      case 'app':
        return this.onApp(top, gesture, step)
      case 'needs':
        return this.onNeeds(top, gesture, step)
      case 'pick':
        return this.onPick(top, gesture, step)
      case 'choose':
        return this.onChoose(top, gesture, step)
      case 'detail':
        return this.onDetail(top, gesture, step)
      case 'more':
        return this.onMore(top, gesture, step)
      case 'group':
        return this.onGroup(top, gesture, step)
      case 'activity':
        return this.onActivity(top, gesture, step)
      case 'record':
        return this.onRecord(top, gesture, step)
      case 'fills': {
        if (step) {
          const rows =
            Math.max(top.item.fills?.length ?? 0, top.item.count ?? 0) > (top.item.fills?.length ?? 0) ? 1 : 0
          this.replaceTop({ ...top, sel: clamp(top.sel + step, (top.item.fills?.length ?? 0) + rows) })
        } else if (gesture === 'double') this.pop()
        else return false
        return true
      }
      case 'help':
        if (step) this.replaceTop({ k: 'help', page: clamp(top.page + step, HELP_PAGES.length) })
        else if (gesture === 'double') this.pop()
        else return false
        return true
      case 'apps':
      case 'accounts': {
        // Swipe through the apps; Tap opens the one in front, as Home's row does.
        const apps = top.k === 'apps' ? appsOf(this.deck) : this.accountApps()
        if (step) {
          const index = clamp(top.index + step, apps.length)
          if (index === top.index) return false
          this.replaceTop({ ...top, index, id: apps[index]?.id })
        } else if (gesture === 'double') this.pop()
        else if (gesture === 'tap') {
          const app = apps[clamp(top.index, apps.length)]
          if (!app) return false
          this.push({ k: 'app', card: app.id, index: 0, id: app.entries?.[0]?.id })
        } else return false
        return true
      }
      case 'today':
        if (gesture === 'tap') this.openActivity()
        else if (gesture === 'double') this.pop()
        else return false
        return true
      case 'shortcuts': {
        // A list to read: they're switched on the phone page or the website, so Tap does nothing.
        if (step) {
          const index = clamp(top.index + step, this.shortcuts.length)
          if (index === top.index) return false
          this.replaceTop({ k: 'shortcuts', index, id: this.shortcuts[index]?.id })
        } else if (gesture === 'double') this.pop()
        else return false
        return true
      }
      case 'away':
        if (gesture === 'tap') {
          this.stack.pop()
          this.openActivity()
        } else if (gesture === 'double') {
          this.stack.pop()
          this.markSeen()
        } else return false
        return true
      case 'actions':
        return this.onActions(top, gesture, step)
      case 'review':
        return this.onReview(top, gesture, step)
      case 'result':
        if (gesture === 'tap' && top.card.record) {
          const record = this.activity.find((a) => a.id === top.card.record)
          this.stack.pop()
          if (record) this.push({ k: 'record', item: record })
          else this.openActivity()
        } else if (gesture === 'double') this.pop()
        else return false
        return true
      case 'frame':
        return this.onFrame(top, gesture, step)
      case 'notice':
        if (gesture === 'tap' && top.card.kind === 'receipt' && top.card.record) {
          const record = this.activity.find((a) => a.id === top.card.record)
          this.stack.pop()
          if (record) this.push({ k: 'record', item: record })
          else this.openActivity()
          return true
        }
        if (gesture === 'tap' && this.open(top.card, 'notice', false)) return true
        if (gesture !== 'tap' && gesture !== 'double') return false
        this.pop()
        this.frameClosedAt = Date.now()
        return true
    }
  }

  /** Re-check what's waiting, then draw. */
  private emit(): void {
    this.pump()
    this.effects.changed()
  }

  private blockedAction(card: Card, actionId: string, requireCurrent = false, changed = false): boolean {
    const latest = this.card(card.id) ?? this.proposals.get(card.id) ?? card
    const find = (c: Card) =>
      c.actions.flatMap((a) => [a, ...(a.variants ?? [])]).find((a) => a.id === actionId)
    const parent = card.actions.find((a) => a.id === actionId || a.variants?.some((v) => v.id === actionId))
    const currentParent = latest.actions.find((a) => a.id === parent?.id)
    if (requireCurrent && !find(latest) && !(changed && currentParent)) {
      this.push({
        k: 'notice',
        card: {
          id: `unavailable:${card.id}`,
          kind: 'notice',
          title: card.title,
          body: [
            { text: 'This action is no longer available', tone: 'normal' },
            { text: 'Go back to refresh your choices', tone: 'dim' },
          ],
          actions: [],
        },
      })
      return true
    }
    const blocked = find(latest)?.blocked ?? currentParent?.blocked ?? find(card)?.blocked
    if (!blocked) return false
    this.push({
      k: 'notice',
      card: {
        id: `blocked:${card.id}`,
        kind: 'notice',
        title: card.title,
        mode: card.mode,
        body: [
          { text: blocked.copy, tone: 'normal' },
          ...(lensFixLine(blocked) ? [{ text: lensFixLine(blocked) ?? '', tone: 'dim' as const }] : []),
        ],
        actions: [],
      },
    })
    return true
  }

  /** Tap on a card: one action opens its review, several open the list. */
  private open(card: Card, origin: Origin, live: boolean): boolean {
    if (card.actions.length === 1) {
      const actionId = card.actions[0]!.id
      if (this.blockedAction(card, actionId)) return true
      if (card.kind === 'setup' && actionId === SETUP_TRY_ACTION) {
        const sent = this.effects.act(card.id, actionId, crypto.randomUUID())
        if (!sent)
          this.push({
            k: 'notice',
            card: {
              id: 'try-offline',
              kind: 'notice',
              title: 'Offline',
              body: [{ text: 'Reconnect to open this page', tone: 'normal' }],
              actions: [],
            },
          })
        return true
      }
      this.push({ k: 'review', card, actionId, origin, since: 0 })
      return true
    }
    if (card.actions.length > 1) {
      this.push({ k: 'actions', card, live, sel: 0, id: card.actions[0]?.id })
      return true
    }
    return false
  }

  private onCards(top: Extract<Screen, { k: 'cards' }>, gesture: Gesture, step: number): boolean {
    if (step) {
      const index = clamp(top.index + step, this.deck.length)
      if (index === top.index) return false
      this.replaceTop({ k: 'cards', index })
      return true
    }
    if (gesture === 'tap') {
      const card = this.deck[top.index]
      return card ? this.open(card, 'deck', true) : false
    }
    this.effects.exit()
    return false
  }

  private onHome(top: Extract<Screen, { k: 'home' }>, gesture: Gesture, step: number): boolean {
    const entries = homeEntries(this.deck)
    if (step) {
      const index = clamp(top.index + step, entries.length)
      if (index === top.index) return false
      this.replaceTop({ k: 'home', index, id: entryId(entries[index]) })
      return true
    }
    if (gesture === 'double') {
      this.effects.exit()
      return false
    }
    const entry = entries[top.index]
    if (!entry) return false
    switch (entry.k) {
      case 'resume':
        return this.open(entry.card, 'deck', true)
      case 'needs':
        this.push({ k: 'needs', index: 0, id: entry.card.entries?.[0]?.id })
        return true
      case 'app':
        this.push({ k: 'app', card: entry.card.id, index: 0, id: entry.card.entries?.[0]?.id })
        return true
      case 'entry':
        return this.go(entry.entry, entry.card, 'home')
      case 'watchlist': {
        // The Watchlist list: a coin opens its New trade, a bet its card.
        const list = this.card('watchlist')
        if (list?.entries) {
          this.push({ k: 'app', card: 'watchlist', index: 0, id: list.entries[0]?.id })
          return true
        }
        const watch = groupsOf(this.deck).find((g) => g.key === 'watch')
        this.push({ k: 'group', key: 'watch', index: 0, id: watch?.cards[0]?.id })
        return true
      }
      case 'activity':
        this.openActivity()
        return true
      case 'more':
        this.push({ k: 'more', sel: 0 })
        return true
    }
  }

  /** A list of entries (an app's home, Needs you): swipe, Tap goes, Double-tap back. */
  private onEntries(
    top: Extract<Screen, { k: 'app' } | { k: 'needs' }>,
    owner: Card | undefined,
    gesture: Gesture,
    step: number,
  ): boolean {
    const list = owner?.entries ?? []
    if (gesture === 'double') {
      this.pop()
      return true
    }
    if (step) {
      const index = clamp(top.index + step, list.length)
      if (index === top.index) return false
      this.replaceTop({ ...top, index, id: list[index]?.id })
      return true
    }
    const entry = list[top.index]
    return entry ? this.go(entry, owner) : false
  }

  private onApp(top: Extract<Screen, { k: 'app' }>, gesture: Gesture, step: number): boolean {
    return this.onEntries(top, this.card(top.card), gesture, step)
  }

  private onNeeds(top: Extract<Screen, { k: 'needs' }>, gesture: Gesture, step: number): boolean {
    return this.onEntries(top, this.card('needs'), gesture, step)
  }

  private onPick(top: Extract<Screen, { k: 'pick' }>, gesture: Gesture, step: number): boolean {
    const cards = top.ids.flatMap((id) => this.card(id) ?? [])
    if (gesture === 'double') {
      this.pop()
      return true
    }
    if (step) {
      const index = clamp(top.index + step, cards.length)
      if (index === top.index) return false
      this.replaceTop({ ...top, index, id: cards[index]?.id })
      return true
    }
    const card = cards[top.index]
    if (!card) return false
    // Nothing it can do now (no money free): its reason, rather than a tap that does nothing.
    if (card.actions.length === 0) {
      this.push({
        k: 'notice',
        card: {
          id: `why:${card.id}`,
          kind: 'notice',
          title: card.title,
          mode: card.mode,
          body: card.body,
          actions: [],
        },
      })
      return true
    }
    return this.open(card, 'deck', true)
  }

  private onChoose(top: Extract<Screen, { k: 'choose' }>, gesture: Gesture, step: number): boolean {
    const apps = this.tradeApps()
    if (gesture === 'double') {
      this.pop()
      return true
    }
    if (step) {
      const index = clamp(top.index + step, apps.length)
      if (index === top.index) return false
      this.replaceTop({ ...top, index, id: apps[index]?.id })
      return true
    }
    const app = apps[top.index]
    const entry = app ? tradeEntry(app) : undefined
    if (!app || !entry) return false
    // The choice is made: New trade's coins replace it, so Back goes to where the menu was opened.
    this.stack.pop()
    return this.go(entry, app)
  }

  private onDetail(top: Extract<Screen, { k: 'detail' }>, gesture: Gesture, step: number): boolean {
    const rows = this.siblings(top)
    const at = rows.findIndex((c) => c.id === top.id)
    if (step) {
      const index = clamp(at + step, rows.length)
      const next = rows[index]
      if (index === at || !next) return false
      this.replaceTop({ ...top, id: next.id, index })
      // The list's pointer follows, so Back lands on the holding last looked at.
      const below = this.stack[this.stack.length - 2]
      if (below?.k === 'home') {
        const home = homeEntries(this.deck).findIndex((e) => entryId(e) === next.id)
        if (home >= 0) this.stack[this.stack.length - 2] = { k: 'home', index: home, id: next.id }
      } else if (below?.k === 'app' || below?.k === 'needs') {
        const list = (below.k === 'app' ? this.card(below.card) : this.card('needs'))?.entries ?? []
        const at2 = list.findIndex((e) => e.go?.to === 'card' && e.go.id === next.id)
        if (at2 >= 0) this.stack[this.stack.length - 2] = { ...below, index: at2, id: list[at2]?.id }
      }
      return true
    }
    if (gesture === 'double') {
      this.pop()
      return true
    }
    const card = rows[at]
    return card ? this.open(card, 'deck', true) : false
  }

  private onMore(top: Extract<Screen, { k: 'more' }>, gesture: Gesture, step: number): boolean {
    const items = this.moreItems()
    if (step) {
      const sel = clamp(top.sel + step, items.length)
      if (sel === top.sel) return false
      this.replaceTop({ k: 'more', sel, key: items[sel]?.key })
      return true
    }
    if (gesture === 'double') {
      this.pop()
      return true
    }
    const item = items[top.sel]
    if (!item) return false
    if (item.key === 'help') this.push({ k: 'help', page: 0 })
    else if (item.key === 'shortcuts') this.push({ k: 'shortcuts', index: 0, id: this.shortcuts[0]?.id })
    else if (item.key === 'apps') this.push({ k: 'apps', index: 0, id: appsOf(this.deck)[0]?.id })
    else if (item.key === 'accounts') this.push({ k: 'accounts', index: 0, id: this.accountApps()[0]?.id })
    else if (item.key === 'today') this.push({ k: 'today' })
    else if (item.group) this.push({ k: 'group', key: item.key, index: 0, id: item.group.cards[0]?.id })
    else return false
    return true
  }

  private onGroup(top: Extract<Screen, { k: 'group' }>, gesture: Gesture, step: number): boolean {
    const group = groupsOf(this.deck).find((g) => g.key === top.key)
    if (gesture === 'double') {
      this.pop()
      return true
    }
    if (!group) return false
    if (step) {
      const index = clamp(top.index + step, group.cards.length)
      if (index === top.index) return false
      this.replaceTop({ ...top, index, id: group.cards[index]?.id })
      return true
    }
    const card = group.cards[top.index]
    return card ? this.open(card, 'deck', true) : false
  }

  private onActivity(top: Extract<Screen, { k: 'activity' }>, gesture: Gesture, step: number): boolean {
    const entries = this.activityEntries(top.app)
    const at = top.id ? entries.findIndex((e) => e.k === 'event' && e.item.id === top.id) : -1
    const current = at >= 0 ? at : clamp(top.index, entries.length)
    if (step) {
      const index = clamp(current + step, entries.length)
      if (index === current) return false
      const entry = entries[index]
      this.replaceTop({ ...top, index, id: entry?.k === 'event' ? entry.item.id : undefined })
      return true
    }
    if (gesture === 'double') {
      this.pop()
      return true
    }
    const entry = entries[current]
    if (!entry) return false
    if (entry.k === 'older') {
      if (!this.activityCursor || this.activityLoading) return false
      this.activityLoading = true
      this.effects.older?.(this.activityCursor)
      return true
    }
    const item = entry.item
    const proposal =
      item.proposal && isPending(item, Date.now()) ? this.proposals.get(item.proposal.cardId) : undefined
    // A pending request opens its live frame, Skip first; anything else opens its record.
    if (proposal) this.push({ k: 'frame', card: proposal, sel: 0, since: 0 })
    else this.push({ k: 'record', item })
    return true
  }

  private onRecord(top: Extract<Screen, { k: 'record' }>, gesture: Gesture, step: number): boolean {
    const item = top.item
    if (gesture === 'double') {
      this.pop()
      // Back lands on this record in the list.
      const list = this.top
      if (list.k === 'activity') this.replaceTop({ ...list, id: item.id })
      return true
    }
    if (step) {
      // The records around it in this list (pending requests open frames, not records).
      const below = this.stack[this.stack.length - 2]
      const records = this.activityEntries(below?.k === 'activity' ? below.app : undefined).flatMap((e) =>
        e.k === 'event' && !isPending(e.item, Date.now()) ? [e.item] : [],
      )
      const at = records.findIndex((a) => a.id === item.id)
      const next = records[clamp(at + step, records.length)]
      if (!next || next.id === item.id) return false
      this.replaceTop({ k: 'record', item: next })
      return true
    }
    const choice = recordChoice(item, Boolean(item.cardId && this.card(item.cardId)))
    if (choice === 'fills') this.push({ k: 'fills', item, sel: 0 })
    else if (choice === 'order' && item.cardId) {
      // Its Cancel, read back first.
      const order = this.card(item.cardId)
      return order ? this.open(order, 'deck', true) : false
    } else if (choice === 'position' && item.cardId) {
      const index = this.holdings.findIndex((c) => c.id === item.cardId)
      this.push({ k: 'detail', id: item.cardId, index: Math.max(0, index), back: 'back' })
    } else return false
    return true
  }

  private onActions(top: Extract<Screen, { k: 'actions' }>, gesture: Gesture, step: number): boolean {
    const card = top.live ? (this.card(top.card.id) ?? top.card) : top.card
    if (step) {
      const sel = clamp(top.sel + step, card.actions.length)
      if (sel === top.sel) return false
      this.replaceTop({ ...top, sel, id: card.actions[sel]?.id })
      return true
    }
    if (gesture === 'double') {
      this.pop()
      return true
    }
    const action = card.actions[top.sel]
    if (!action) return false
    if (this.blockedAction(card, action.id)) return true
    this.push({ k: 'review', card, actionId: action.id, origin: top.live ? 'deck' : 'notice', since: 0 })
    return true
  }

  /**
   * The wearer said "yes" with a read-back in front: it sends after
   * `LENS.voiceYesMs` with a bar draining, exactly as a tap would (the same
   * reviewed terms). Tap sends now; any other gesture stops it. False when
   * there's no read-back that could be sent (the caller says so).
   */
  voiceYes(): boolean {
    const top = this.top
    if (top.k !== 'review' || top.yesAt !== undefined) return false
    if (this.unsafeReview || (top.changed && !guardPassed(top.since))) return false
    const started = { ...top, yesAt: Date.now() }
    this.replaceTop(started)
    this.clearYes()
    this.yesTimer = setTimeout(() => {
      this.yesTimer = null
      const now = this.top
      // Still the same read-back, still counting: send it as a tap would.
      if (now.k === 'review' && now.yesAt === started.yesAt && now.card.id === started.card.id)
        this.onReview({ ...now, yesAt: undefined }, 'tap', 0)
      this.emit()
    }, LENS.voiceYesMs)
    this.emit()
    return true
  }

  private clearYes(): void {
    if (this.yesTimer) clearTimeout(this.yesTimer)
    this.yesTimer = null
  }

  private onReview(top: Extract<Screen, { k: 'review' }>, gesture: Gesture, step: number): boolean {
    if (top.yesAt !== undefined) {
      this.clearYes()
      // Tap sends now; anything else stops the countdown and leaves the read-back as it was.
      if (gesture !== 'tap') {
        this.replaceTop({ ...top, yesAt: undefined })
        return true
      }
      top = { ...top, yesAt: undefined }
    }
    if (gesture === 'double') {
      this.pop()
      return true
    }
    const sizes = sizesOf(top.card, top.actionId)
    if (step) {
      // A swipe changes the preset value (lower up, higher down), never the action itself.
      if (!sizes || sizes.options.length < 2) return false
      const index = clamp(sizes.index + step, sizes.options.length)
      if (index === sizes.index) return false
      // A changed review stays changed, and its guard starts again once the new value is drawn.
      this.replaceTop({ ...top, actionId: sizes.options[index]!.id, ...(top.changed ? { since: 0 } : {}) })
      return true
    }
    // A review that can't show its terms whole offers no Send (final spec, "Display and wording").
    if (this.unsafeReview) return false
    // A changed review must be on the lens a second before it can be approved.
    if (top.changed && !guardPassed(top.since)) return false
    const action = sizes?.options[sizes.index]
    if (this.blockedAction(top.card, top.actionId, top.origin === 'deck', Boolean(top.changed))) return true
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    this.replaceTop({ k: 'sending', card: top.card, actionId: top.actionId, requestId, origin: top.origin })
    this.effects.changed()
    if (!this.effects.act(top.card.id, top.actionId, requestId, action?.terms)) {
      this.showResult(
        { k: 'sending', card: top.card, actionId: top.actionId, requestId, origin: top.origin },
        localResult(top.card, 'Not sent', ['Not sent', 'You are offline', 'Nothing went out']),
      )
      return true
    }
    // No answer in time: say the status is unknown rather than hold "Sending" forever.
    this.sendTimer = setTimeout(() => {
      this.sendTimer = null
      const now = this.top
      if (now.k !== 'sending' || now.requestId !== requestId) return
      this.unanswered.add(requestId)
      // Only the latest few: an answer that never comes doesn't keep its id forever.
      if (this.unanswered.size > MAX_UNANSWERED)
        this.unanswered.delete(this.unanswered.values().next().value!)
      this.showResult(
        now,
        localResult(top.card, 'Unknown', [
          'Status unknown',
          'Order may have been sent',
          'Check Activity before trying again',
          'Do not send a second order yet',
        ]),
      )
      this.emit()
    }, GLASSES_TIMING.sendTimeoutMs)
    return false
  }

  private onFrame(top: Extract<Screen, { k: 'frame' }>, gesture: Gesture, step: number): boolean {
    const card = top.card
    const choices = alertChoices(card)
    if (step) {
      const sel = clamp(top.sel + step, choices.length)
      this.armReset()
      if (sel === top.sel) return false
      this.replaceTop({ ...top, sel })
      return true
    }
    // A tap meant for the screen before can't act on a frame that just appeared.
    if (gesture === 'tap' && !guardPassed(top.since)) return false
    const proposal = isProposal(card) && card.status === undefined
    if (gesture === 'double' || top.sel === 0) {
      // Skip (a proposal) or Done (a notice): back to the caller, nothing more drains.
      this.stack.pop()
      this.closeFrame(top)
      if (proposal && card.skip) {
        this.proposals.delete(card.id)
        this.effects.skip?.(card.skip)
      }
      return true
    }
    if (proposal) {
      const action = card.actions[0]
      if (!action) return false
      if (this.blockedAction(card, action.id)) return true
      if (this.resetTimer) clearTimeout(this.resetTimer)
      this.push({ k: 'review', card, actionId: action.id, origin: 'frame', since: 0 })
      return true
    }
    // A call's Review: its copies (each with its read-back) and Ignore, from the card as it is now.
    if (card.kind === 'call' && card.status === undefined && card.actions.length > 1) {
      this.stack.pop()
      this.closeFrame(top)
      if (!this.open(this.card(card.id) ?? card, 'frame', true)) this.openActivity()
      return true
    }
    // A notice's way out: its holding's Detail, or Activity. Either way the frame is done.
    this.stack.pop()
    this.closeFrame(top)
    const holding = card.opens && card.status === undefined ? this.card(card.opens) : undefined
    if (holding) {
      const index = this.holdings.findIndex((c) => c.id === holding.id)
      this.push({ k: 'detail', id: holding.id, index: Math.max(0, index), back: 'back' })
    } else this.openActivity()
    return true
  }

  // ── The screen ────────────────────────────────────────────────────────────

  view(ctx: ViewContext): GlassView | null {
    // The session starts with the first page drawn (While away's timer).
    this.sessionFrom ??= ctx.now
    const view = this.withWaiting(this.lens3(this.build(ctx), ctx), ctx)
    this.built = view ? { top: this.top, view } : null
    return view
  }

  /**
   * Alerts or proposals waiting for a screen they may take over (they never
   * interrupt a review, Sending, a Result, voice or another frame): a mark
   * blinks at the top-right edge with how many, so the wearer knows to go back.
   */
  private withWaiting(view: GlassView | null, ctx: ViewContext): GlassView | null {
    const count = this.waiting.length + this.heldPlain.length
    const top = this.top
    if (!view || count === 0 || PASSIVE.has(top.k) || top.k === 'voice') return view
    const on = Math.floor(ctx.now / LENS.waitingBlinkMs) % 2 === 0
    const mark = `${on ? GLYPH.up : ' '}${count}`
    return { ...view, headerRight: view.headerRight ? `${view.headerRight} ${mark}` : mark }
  }

  /**
   * Lens 3.0 (plan R7): the screen's template, where the glasses draw pictures.
   * The view's words are untouched; the layout adds what the pictures show.
   */
  private lens3(view: GlassView | null, ctx: ViewContext): GlassView | null {
    if (!view || !ctx.pictures) return view
    const top = this.top
    const cardOf = (id: string) => this.card(id)
    switch (top.k) {
      case 'home': {
        const layout = homeLayout(this.deck, top.index)
        return layout ? { ...view, layout } : view
      }
      case 'app': {
        const app = this.card(top.card)
        if (!app?.entries) return view
        const index = clamp(top.index, app.entries.length)
        // The Watchlist runs its pulse line; an app's home lists its holdings as bars or meters.
        if (app.id === 'watchlist') {
          const layout = pulseLayout(app.entries, index)
          return layout ? { ...view, layout } : view
        }
        return withLayout(view, listLayout(app.entries, index, cardOf))
      }
      case 'choose': {
        const apps = this.tradeApps()
        const layout = apps.length ? stripLayout(apps, clamp(top.index, apps.length)) : undefined
        return layout ? { ...view, layout } : view
      }
      case 'cards': {
        const card = this.deck[top.index]
        const layout = card ? codeLayout(card) : undefined
        return layout ? { ...view, layout } : view
      }
      case 'help': {
        const layout = legendLayout(HELP_PAGES[clamp(top.page, HELP_PAGES.length)] ?? [])
        return layout ? { ...view, layout } : view
      }
      case 'shortcuts': {
        const layout = checklistLayout(this.shortcuts, clamp(top.index, this.shortcuts.length))
        return layout ? { ...view, layout } : view
      }
      case 'apps': {
        const apps = appsOf(this.deck)
        const layout = apps.length ? stripLayout(apps, clamp(top.index, apps.length)) : undefined
        return layout ? { ...view, layout } : view
      }
      case 'accounts': {
        const apps = this.accountApps()
        const layout = panelsLayout(apps[clamp(top.index, apps.length)])
        return layout ? { ...view, layout } : view
      }
      case 'today': {
        const layout = arcLayout(this.deck.find((c) => c.kind === 'session'))
        return layout ? { ...view, layout } : view
      }
      case 'needs': {
        const list = this.card('needs')?.entries ?? []
        return withLayout(view, listLayout(list, clamp(top.index, list.length), cardOf))
      }
      case 'detail': {
        const card = this.card(top.id)
        const layout = card ? detailLayout(card) : undefined
        return layout ? { ...view, layout } : view
      }
      case 'review': {
        const sizes = sizesOf(top.card, top.actionId)
        const action = sizes?.options[sizes.index]
        const layout = action ? (swapLayout(top.card, action) ?? reviewLayout(action, sizes)) : undefined
        return layout ? { ...view, layout } : view
      }
      case 'frame': {
        const layout = frameLayout(top.card, top.sel, ctx.now)
        return layout ? { ...view, layout } : view
      }
      case 'notice': {
        const layout = callLayout(top.card)
        return layout ? { ...view, layout } : view
      }
      case 'voice':
        return { ...view, layout: voiceLayout(top.phase, top.text) }
      case 'away':
        return { ...view, layout: awayLayout(top.items, ctx.now, this.sessionFrom) }
      default:
        return view
    }
  }

  private build(ctx: ViewContext): GlassView | null {
    const top = this.top
    switch (top.k) {
      case 'voice':
        return voiceView({ phase: top.phase, text: top.text, how: top.how }, ctx)
      case 'away':
        return awayView(top.items, this.mode, ctx)
      case 'result':
        return resultView(top.card, ctx)
      case 'frame':
        return alertView(top.card, top.sel, ctx)
      case 'notice':
        // A Result that arrived later (an Unknown settled, a wallet answered) reads like any Result.
        return top.card.kind === 'receipt' && top.card.status
          ? resultView(top.card, ctx)
          : cardView(top.card, ctx)
      case 'actions': {
        const card = top.live ? (this.card(top.card.id) ?? top.card) : top.card
        return actionsView(card, clamp(top.sel, card.actions.length), ctx)
      }
      case 'review':
      case 'sending': {
        const sizes = sizesOf(top.card, top.actionId)
        const action = sizes?.options[sizes.index]
        if (!action || !sizes) return cardView(top.card, ctx)
        if (top.k === 'sending') return sendingView(top.card, action, ctx)
        const settling = Boolean(top.changed && !guardPassed(top.since))
        // Remembered for the tap: a review whose terms can't show whole sends nothing.
        this.unsafeReview = !reviewFits(top.card, action, ctx)
        const yes =
          top.yesAt !== undefined
            ? (() => {
                const leftMs = Math.max(0, top.yesAt + LENS.voiceYesMs - ctx.now)
                return { left: leftMs / LENS.voiceYesMs, seconds: Math.ceil(leftMs / 1000) }
              })()
            : undefined
        return confirmView(
          top.card,
          action,
          ctx,
          { index: sizes.index, count: sizes.options.length, unit: sizes.unit },
          { changed: top.changed, settling, ...(yes ? { yes } : {}) },
        )
      }
      case 'cards': {
        const card = this.deck[top.index]
        if (!card) return null
        const base = cardView(
          card,
          ctx,
          this.deck.length > 1 ? `${top.index + 1}/${this.deck.length}` : undefined,
        )
        return card.hint
          ? base
          : { ...base, hint: (ctx.fit ?? ((t) => t))(setupHint(card, this.deck.length), 'hint') }
      }
      case 'home':
        return this.deck.length ? homeView(this.deck, top.index, ctx) : null
      case 'app': {
        const app = this.card(top.card)
        return app
          ? appView(app, clamp(top.index, app.entries?.length ?? 0), ctx)
          : homeView(this.deck, 0, ctx)
      }
      case 'needs': {
        const needs = this.card('needs')
        const list = needs?.entries ?? []
        return listView(
          {
            header: [['Needs you', this.mode].filter(Boolean).join(' · '), 'Needs you'],
            rows: list.map((e) => ({ text: e.text, needs: e.needs, tap: e.go ? 'Tap: fix' : null })),
            selected: clamp(top.index, list.length),
            back: 'back',
          },
          ctx,
        )
      }
      case 'pick': {
        const cards = top.ids.flatMap((id) => this.card(id) ?? [])
        // One coin on several apps (from the Watchlist): each row names its app.
        const several = new Set(cards.map((c) => c.app)).size > 1
        const appOf = (c: Card) => (c.app ? this.card(`app:${c.app}`)?.title : undefined)
        const app = !several && cards[0]?.app ? this.card(`app:${cards[0].app}`) : undefined
        return listView(
          {
            header: [
              [top.title, app?.title, this.mode].filter(Boolean).join(' · '),
              [top.title, app?.title].filter(Boolean).join(' · '),
              top.title,
            ],
            rows: cards.map((c) => ({
              text: several
                ? [appOf(c), c.row?.text ?? c.title].filter(Boolean).join(' · ')
                : (c.row?.text ?? c.title),
              tap:
                c.actions.length > 1 ? 'Tap: long or short' : c.actions.length ? 'Tap: review' : 'Tap: why',
            })),
            selected: clamp(top.index, cards.length),
            back: 'back',
          },
          ctx,
        )
      }
      case 'choose': {
        const apps = this.tradeApps()
        return listView(
          {
            header: [['New trade', this.mode].filter(Boolean).join(' · '), 'New trade'],
            rows: apps.map((a) => ({ text: a.row?.text ?? a.title, tap: 'Tap: choose' })),
            selected: clamp(top.index, apps.length),
            back: 'back',
          },
          ctx,
        )
      }
      case 'detail': {
        const rows = this.siblings(top)
        const index = rows.findIndex((c) => c.id === top.id)
        const card = rows[index] ?? this.card(top.id)
        return card
          ? detailView(card, { index: Math.max(0, index), count: rows.length }, ctx, top.back)
          : homeView(this.deck, 0, ctx)
      }
      case 'more':
        return moreView(this.moreItems(), top.sel, this.mode, ctx)
      case 'group': {
        const group = groupsOf(this.deck).find((g) => g.key === top.key)
        const card = group?.cards[top.index]
        if (card && group) return groupCardView(card, { index: top.index, count: group.cards.length }, ctx)
        return emptyGroup(group?.label ?? 'More', this.mode, ctx)
      }
      case 'activity': {
        const entries = this.activityEntries(top.app)
        const at = top.id ? entries.findIndex((e) => e.k === 'event' && e.item.id === top.id) : -1
        return activityView(
          entries,
          at >= 0 ? at : clamp(top.index, entries.length),
          this.mode,
          ctx,
          this.activityLoading,
          top.app ? this.card(`app:${top.app}`)?.title : undefined,
        )
      }
      case 'record': {
        const item = top.item
        // The event's own network, never the one browsed now.
        return recordView(
          item,
          recordChoice(item, Boolean(item.cardId && this.card(item.cardId))),
          modeLabel(item.mode) || this.mode,
          ctx,
        )
      }
      case 'fills':
        return fillsView(top.item, top.sel, modeLabel(top.item.mode) || this.mode, ctx)
      case 'help':
        return helpView(top.page, ctx)
      case 'apps': {
        const apps = appsOf(this.deck)
        return listView(
          {
            header: [['Your apps', this.mode].filter(Boolean).join(' · '), 'Your apps'],
            rows: apps.map((a) => ({
              text: a.row?.text ?? a.title,
              needs: Boolean(a.row?.needs),
              tap: 'Tap: open',
            })),
            selected: clamp(top.index, apps.length),
            back: 'back',
          },
          ctx,
        )
      }
      case 'accounts': {
        const apps = this.accountApps()
        const index = clamp(top.index, apps.length)
        const app = apps[index]
        const f = Object.fromEntries(app?.facts ?? []) as Record<string, string>
        return {
          headerLeft: [app?.title ?? 'Accounts', modeLabel(app?.mode) || this.mode]
            .filter(Boolean)
            .join(' · '),
          headerRight: apps.length > 1 ? `${index + 1}/${apps.length}` : '',
          body: [
            { text: `Total ${f.Total ?? '—'} · Ready ${f.Ready ?? '—'}`, tone: 'bright' },
            { text: `Open: ${f.Open ?? '—'}`, tone: 'normal' },
            { text: `Risk: ${f.Risk ?? '—'}`, tone: 'normal' },
          ],
          hint:
            apps.length > 1 ? 'Swipe: apps · Tap: open · Double-tap: back' : 'Tap: open · Double-tap: back',
          freshness: ctx.connected ? 'live' : 'offline',
        }
      }
      case 'today': {
        const session = this.deck.find((c) => c.kind === 'session')
        const usd = session?.todayUsd
        const today = typeof usd === 'number' ? `Today ${signedCompactUsd(usd)}` : 'Today'
        return {
          headerLeft: [today, this.mode].filter(Boolean).join(' · '),
          headerRight: '',
          body: [
            { text: today, tone: 'bright' },
            {
              text: session?.day ? 'Your P/L over the last day' : 'Your day shows here soon',
              tone: 'normal',
            },
          ],
          hint: 'Tap: activity · Double-tap: back',
          freshness: ctx.connected ? 'live' : 'offline',
        }
      }
      case 'shortcuts': {
        const on = this.shortcuts.filter((item) => item.on).length
        return listView(
          {
            header: [
              ['Shortcuts', `${on} on`, this.mode].filter(Boolean).join(' · '),
              `Shortcuts · ${on} on`,
              'Shortcuts',
            ],
            rows: this.shortcuts.map((item) => ({
              text: `${item.name} · ${item.on ? 'on' : 'off'}`,
              dim: !item.on,
              tap: null,
            })),
            selected: clamp(top.index, this.shortcuts.length),
            back: 'back',
          },
          ctx,
        )
      }
    }
  }
}

/** Before linking: setup cards exit on Double-tap. */
function setupHint(card: Card, count: number): string {
  if (card.kind === 'setup' && card.actions[0]?.id === SETUP_TRY_ACTION) return 'Tap: try · Double-tap: exit'
  if (card.actions.length > 1) return 'Tap: actions · Double-tap: exit'
  if (card.actions.length === 1) return 'Tap: review · Double-tap: exit'
  return count > 1 ? 'Swipe: next · Double-tap: exit' : 'Double-tap: exit'
}

/** The watchlist with nothing in it yet: what it is for. */
function emptyGroup(label: string, mode: string, ctx: ViewContext): GlassView {
  return {
    headerLeft: [label, mode].filter(Boolean).join(' · '),
    headerRight: '',
    body: [
      { text: 'Nothing watched yet', tone: 'normal' },
      { text: 'Add coins and bets on the website', tone: 'dim' },
    ],
    hint: (ctx.fit ?? ((t) => t))('Double-tap: back', 'hint'),
    freshness: 'live',
  }
}

/**
 * One frame for a batch of orders filled outside Sōba: "3 ETH orders filled
 * outside Soba" / "Bought 0.0054 ETH · $9.12 in all", or across coins "12
 * orders filled on 3 coins" / "Latest: sold 0.0149 ETH · $25". Its words and
 * members are frozen while it shows.
 */
function fillFrame(fills: Card[], now: number): Card {
  const latest = fills[fills.length - 1]!
  if (fills.length === 1) return latest
  const coins = new Set(fills.map((c) => c.fill?.coin ?? c.subject ?? c.title))
  const coin = coins.size === 1 ? [...coins][0]! : null
  const n = fills.length
  return {
    id: `fills-${latest.id}`,
    kind: 'alert',
    title: 'Orders filled',
    mode: latest.mode,
    asOf: latest.asOf ?? now,
    body: [
      {
        text: coin
          ? fitFirst([`${n} ${coin} orders filled outside Soba`, `${n} ${coin} orders filled`])
          : `${n} orders filled on ${coins.size} coins`,
        tone: 'bright',
      },
      {
        text:
          coin && fills.some((c) => c.fill)
            ? fillTotals(fills, coin)
            : latest.fill
              ? fitFirst([
                  `Latest: ${fillPhrase(latest.fill)}`,
                  `Latest: ${latest.fill.side === 'buy' ? 'bought' : 'sold'} ${latest.fill.coin}${latest.fill.valueUsd !== null ? ` · ${formatUsd(latest.fill.valueUsd)}` : ''}`,
                ])
              : fitFirst([`Latest: ${lowerFirst(latest.body[0]?.text ?? '')}`]),
        tone: 'normal',
      },
    ],
    actions: [],
  }
}

type FillNumbers = NonNullable<Card['fill']>

/** "sold 0.0149 ETH · $25": one fill at its exact size, and its dollars. */
const fillPhrase = (f: FillNumbers) =>
  `${f.side === 'buy' ? 'bought' : 'sold'} ${exactQty(f.size)} ${f.coin}${f.valueUsd !== null ? ` · ${formatUsd(f.valueUsd)}` : ''}`

/**
 * One coin's batch in money, sizes exact and every line within the lens:
 * "Bought 0.0054 ETH · $9.12 in all", or "Bought $6.10 · sold $3.02 in all".
 */
function fillTotals(fills: Card[], coin: string): string {
  const sum = (side: 'buy' | 'sell', of: 'size' | 'valueUsd') =>
    fills.reduce((total, c) => (c.fill?.side === side ? total + (c.fill[of] ?? 0) : total), 0)
  const bought = sum('buy', 'size')
  const sold = sum('sell', 'size')
  if (bought > 0 && sold > 0)
    return fitFirst([
      `Bought ${formatUsd(sum('buy', 'valueUsd'))} · sold ${formatUsd(sum('sell', 'valueUsd'))} in all`,
      `Bought ${formatUsd(sum('buy', 'valueUsd'))} · sold ${formatUsd(sum('sell', 'valueUsd'))}`,
    ])
  const verb = bought > 0 ? 'Bought' : 'Sold'
  const size = exactQty(bought > 0 ? bought : sold)
  const usd = formatUsd(sum(bought > 0 ? 'buy' : 'sell', 'valueUsd'))
  return fitFirst([
    `${verb} ${size} ${coin} · ${usd} in all`,
    `${verb} ${size} ${coin} · ${usd}`,
    `${verb} ${usd} of ${coin}`,
  ])
}

/** A Result made on the glasses themselves, when the server can't give one. */
function localResult(card: Card, status: string, lines: string[]): Card {
  return {
    id: `local-${Date.now()}`,
    kind: 'receipt',
    title: `Result ${card.target ?? card.title}`,
    mode: card.mode,
    status,
    body: lines.map((text, i) => ({ text, tone: i === 0 ? 'bright' : 'normal' })),
    actions: [],
  }
}
