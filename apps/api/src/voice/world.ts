import {
  type Action,
  APP,
  availability,
  type Card,
  type CardAction,
  type CardLine,
  conditionLines,
  describeDo,
  describeShortcut,
  describeWhen,
  type EarnProduct,
  GLYPH,
  type Mode,
  modeLabelFor,
  networkOf,
  OPEN,
  type Portfolio,
  type PortfolioConnection,
  PROVIDER,
  type Presets,
  type Shortcut as Rule,
  SHORTCUTS,
  type ShortcutDo,
  type ShortcutRule,
  ShortcutRuleSchema,
  type ShortcutWhen,
  SWAP,
  VENUES,
  type VenueId,
  VOICE,
  type WatchItem,
  type WatchQuote,
} from '@soba/core'
import { compactUsd, formatCents } from '@soba/glass-format'
import { formatUsdPrice } from '../cards/numbers'
import { cancelWords, openWords } from '../cards/open'
import { venueWords } from '../cards/positions'
import { predictionTradable, predictionWords } from '../cards/predictions'
import { swapWords, transferWords, walletLensSwapWords } from '../cards/swap'
import type { CoinContext } from '../nansen/context'
import {
  actionForVenue,
  checkPredictionAction,
  checkVenueAction,
  STOP_RANGE_PCT,
  type TradeOrder,
} from '../trade/orders'
import { concreteAction, concreteBet } from '../trade/terms'
import type {
  OpenOrder,
  Position,
  PredictionAction,
  PredictionPosition,
  SwapOrder,
  TransferOrder,
  VenueAction,
  VenueOrder,
} from '../venues/types'
import type { HelpTopic, Intent, RuleIntent } from './intent'

/**
 * What a spoken command can see and touch. The model reads a small snapshot of
 * the user's accounts in which everything is named by a short ref ("p1",
 * "b2"); the refs map back to real positions here, on the server. The model
 * proposes; `resolveIntent` checks every value before anything reaches the
 * read-back, and the tap on the read-back is what sends it.
 */

// Rounded for reading aloud: prices to 6 significant digits, money to cents, percents to 0.1.
const sig = (n: number) => Number(n.toPrecision(6))
const money = (n: number) => Math.round(n * 100) / 100
const pct1 = (n: number) => Math.round(n * 10) / 10

/** Another action already on the lens (a send, a call to copy, mute): voice can pick it by name. */
export interface Shortcut {
  title: string
  mode?: Mode
  action: CardAction
}

export interface VoiceWorld {
  mode: Mode
  /** What the model reads. */
  snapshot: Record<string, unknown>
  positions: Map<string, Position>
  bets: Map<string, PredictionPosition>
  watching: Map<string, { item: WatchItem; quote: WatchQuote | undefined }>
  shortcuts: Map<string, Shortcut>
  /** The user's standing rules (Sōba shortcuts), by ref ("r1"), to switch by voice. */
  rules: Map<string, Rule>
  /** Connections Sōba can trade on from the glasses. */
  tradable: Set<string>
  /** Orders waiting at a venue that Sōba can cancel, by ref ("o1"). */
  orders: Map<string, VenueOrder>
  /** Connected apps by ref ("a1"), for swaps and moves. */
  apps: Map<string, PortfolioConnection>
  /** Where a spoken "long BTC" opens: the first app that can open trades (Hyperliquid first). */
  openOn: { connectionId: string; venue: Position['venue']; mode: Mode } | null
  /** Where a spoken "bet $10 on yes" goes: the first Polymarket account that can bet. */
  betOn: { connectionId: string } | null
  presets: Presets
  readOnly: boolean
  /** Words the speech model should expect: the user's coins and apps. */
  keyterms: string[]
  /** How the lens names an account ("Hyperliquid · …4f2a" when there are two there). */
  account: (connectionId: string) => string | undefined
}

const APP_TERMS = [
  'Hyperliquid',
  'Polymarket',
  'Bybit',
  'Binance',
  'OKX',
  'Coinbase',
  'liquidation',
  'margin',
  'PnL',
]

/**
 * Coins people ask about whether or not they hold them ("alert me if BTC hits
 * 70k"). Without the hint, ElevenLabs heard a spoken "ETH" as "F" or "myeth";
 * with it, as ETH every time (S09 check, three voices).
 */
const COMMON_COINS = ['BTC', 'ETH', 'SOL', 'HYPE']

export function buildWorld(input: {
  portfolio: Portfolio
  watchlist: WatchItem[]
  quotes: Map<string, WatchQuote>
  shortcuts: Shortcut[]
  /** The user's shortcuts (rules), to switch by voice. */
  rules?: Rule[]
  presets: Presets
  readOnly: boolean
  now?: number
  /** A coin's last 24 hours from Nansen, when already read (never spends a credit here). */
  marketOf?: (symbol: string) => CoinContext | null
  /** How the lens names an account; without it, the venue. */
  account?: (connectionId: string) => string
  /** What each app is earning now (staking, vaults, lending, savings), from the last read. */
  earn?: EarnProduct[]
  /**
   * Each app's money, as ready words (`36-money-readiness.md`): where it is
   * when it isn't where the app trades ("all on spot"), and what Add money
   * would do there first ("Get practice money").
   */
  moneyOf?: (connectionId: string) => { short: string | null; addMoney: string | null }
}): VoiceWorld {
  const { portfolio } = input
  /** Nansen's last 24 hours for a coin, as ready phrases (the model copies them as they are). */
  const market = (symbol: string) => {
    const c = input.marketOf?.(symbol)
    if (!c) return null
    const { perp, flow } = c
    return {
      source: 'Nansen',
      pressure: perp
        ? `${perp.pressureUsd >= 0 ? 'buyers' : 'sellers'} led by ${compactUsd(perp.pressureUsd)}`
        : null,
      traders: perp?.traders ?? null,
      openInterest: perp ? compactUsd(perp.openInterestUsd) : null,
      funding: perp
        ? `${perp.fundingAnnual >= 0 ? '+' : '-'}${Math.abs(perp.fundingAnnual * 100).toFixed(1)}% a year`
        : null,
      priceChangePct: perp?.priceChange == null ? null : pct1(perp.priceChange * 100),
      exchanges: flow?.exchangeNetUsd
        ? `${compactUsd(flow.exchangeNetUsd)} ${flow.exchangeNetUsd > 0 ? 'into' : 'out of'} exchanges`
        : null,
      whales: flow?.whaleNetUsd
        ? `whales ${flow.whaleNetUsd > 0 ? 'added' : 'cut'} ${compactUsd(flow.whaleNetUsd)}`
        : null,
    }
  }
  const positions = new Map<string, Position>()
  const bets = new Map<string, PredictionPosition>()
  const watching = new Map<string, { item: WatchItem; quote: WatchQuote | undefined }>()
  const shortcuts = new Map<string, Shortcut>()
  const tradable = new Set<string>()

  const orders = new Map<string, VenueOrder>()
  const apps = new Map<string, PortfolioConnection>()
  for (const c of portfolio.connections) {
    apps.set(`a${apps.size + 1}`, c)
    if (c.can.includes('manage')) tradable.add(c.connectionId)
    for (const p of c.positions) positions.set(`p${positions.size + 1}`, p)
    for (const b of c.predictions) bets.set(`b${bets.size + 1}`, b)
    for (const o of c.orders) orders.set(`o${orders.size + 1}`, o)
  }
  const opener = input.readOnly
    ? undefined
    : [...portfolio.connections]
        .filter((c) => PROVIDER[c.venue].actions.includes('open'))
        .sort(
          (a, b) =>
            Number(b.can.includes('open')) - Number(a.can.includes('open')) ||
            Number(b.venue === 'hyperliquid') - Number(a.venue === 'hyperliquid'),
        )[0]
  const openOn = opener ? { connectionId: opener.connectionId, venue: opener.venue, mode: opener.mode } : null
  const bettor = input.readOnly ? undefined : portfolio.connections.find((c) => c.venue === 'polymarket')
  const betOn = bettor ? { connectionId: bettor.connectionId } : null
  const frees = portfolio.connections
    .filter((c) => VENUES[c.venue].kind !== 'wallet')
    .map((c) => c.freeUsd)
    .filter((v): v is number => v !== null)
  for (const item of input.watchlist) {
    watching.set(`w${watching.size + 1}`, { item, quote: input.quotes.get(item.id) })
  }
  for (const s of input.shortcuts) shortcuts.set(`s${shortcuts.size + 1}`, s)

  const appName = (venue: Position['venue'], mode: Mode) =>
    `${VENUES[venue].name} (${modeLabelFor(venue, mode)})`

  const snapshot = {
    account: portfolio.demo
      ? 'a public demo account (read-only)'
      : portfolio.mode === 'live'
        ? 'Live (real money)'
        : 'Testnet (test money)',
    totals: {
      valueUsd: portfolio.totals.valueUsd === null ? null : money(portfolio.totals.valueUsd),
      openPnlUsd: money(portfolio.totals.pnlUsd),
      positions: portfolio.totals.positions,
      bets: portfolio.totals.predictions,
      apps: portfolio.totals.apps,
      /** Free to trade across the trading apps (worked out here, so the model never adds). */
      freeUsd: frees.length ? money(frees.reduce((sum, v) => sum + v, 0)) : null,
    },
    canOpen: openOn !== null,
    canBet: betOn !== null,
    apps: [...apps].map(([ref, c]) => ({
      ref,
      app: appName(c.venue, c.mode),
      valueUsd: c.valueUsd === null ? null : money(c.valueUsd),
      freeUsd: c.freeUsd === null ? null : money(c.freeUsd),
      openPnlUsd: money(c.pnlUsd),
      status: c.login.state === 'trading' ? c.health : c.login.state,
      canTrade: tradable.has(c.connectionId),
      canSwap: c.can.includes('swap'),
      canMove: c.can.includes('move'),
      /** Null when its money is where it trades; else a few words on where it is. */
      money: input.moneyOf?.(c.connectionId).short ?? null,
      /** What "add money" does here first, or null when Sōba can't help. */
      addMoney: input.moneyOf?.(c.connectionId).addMoney ?? null,
      quoteCoin: c.spot?.quote ?? null,
      spot: c.holdings
        .slice(0, 8)
        .map((h) => ({ coin: h.asset, amount: sig(h.amount), valueUsd: money(h.valueUsd) })),
    })),
    positions: [...positions].map(([ref, p]) => ({
      ref,
      app: appName(p.venue, p.mode),
      symbol: p.symbol,
      side: p.side,
      leverage: Math.round(p.leverage),
      size: sig(p.size),
      entryPrice: sig(p.entryPrice),
      markPrice: sig(p.markPrice),
      pnlUsd: money(p.unrealizedPnlUsd),
      returnOnMarginPct: pct1(p.returnOnMargin * 100),
      liquidationPrice: p.liquidationPrice === null ? null : sig(p.liquidationPrice),
      liquidationDistancePct:
        p.liquidationDistancePct === null ? null : pct1(Math.min(p.liquidationDistancePct, 999)),
      stopPrice: p.stopPrice === null ? null : sig(p.stopPrice),
      takeProfitPrice: p.takeProfitPrice === null ? null : sig(p.takeProfitPrice),
      margin: p.marginMode,
      last24h: market(p.symbol),
      canTrade: tradable.has(p.connectionId),
    })),
    bets: [...bets].map(([ref, b]) => ({
      ref,
      app: appName(b.venue, b.mode),
      market: b.title,
      outcome: b.outcome,
      shares: sig(b.shares),
      priceCents: pct1(b.price * 100),
      valueUsd: money(b.valueUsd),
      pnlUsd: money(b.pnlUsd),
      pnlPct: pct1(b.pnlPct * 100),
      ends: b.endsAt === null ? null : new Date(b.endsAt).toISOString().slice(0, 10),
      won: b.redeemable,
      canTrade: predictionTradable(b),
    })),
    watching: [...watching].map(([ref, { item, quote }]) =>
      item.kind === 'coin'
        ? {
            ref,
            coin: item.symbol,
            priceUsd: quote?.price == null ? null : sig(quote.price),
            change24hPct: quote?.change24h == null ? null : pct1(quote.change24h * 100),
            last24h: market(item.symbol),
            alerts: item.alerts.filter((a) => a.firedAt === null).map((a) => `${a.direction} ${a.value}`),
          }
        : {
            ref,
            market: item.title,
            outcome: item.outcome,
            priceCents: quote?.price == null ? null : pct1(quote.price * 100),
            change24hCents: quote?.change24h == null ? null : pct1(quote.change24h * 100),
            alerts: item.alerts
              .filter((a) => a.firedAt === null)
              .map((a) => `${a.direction} ${pct1(a.value * 100)}¢`),
          },
    ),
    orders: [...orders].map(([ref, o]) => ({
      ref,
      app: appName(o.venue, o.mode),
      coin: o.symbol,
      kind: o.kind,
      side: o.side,
      price: (o.triggerPrice ?? o.price) === null ? null : sig((o.triggerPrice ?? o.price) as number),
      size: sig(o.size),
      reduceOnly: o.reduceOnly,
    })),
    earning: (input.earn ?? [])
      .filter((p) => p.position)
      .map((p) => ({
        app: appName(p.venue, p.mode),
        product: p.name,
        asset: p.asset,
        amount: sig(p.position!.amount),
        valueUsd: money(p.position!.valueUsd),
        yearlyRatePct: p.apy === null ? null : pct1(p.apy * 100),
        leaving: p.position!.pending ? sig(p.position!.pending.amount) : null,
      })),
    shortcuts: [...shortcuts].map(([ref, s]) => ({ ref, does: s.action.label, on: s.title })),
    rules: (input.rules ?? []).map((r, i) => ({
      ref: `r${i + 1}`,
      name: r.name,
      rule: describeShortcut(r),
      on: r.on,
    })),
    presets: {
      closePercents: input.presets.closePercents,
      marginStepUsd: input.presets.marginStepUsd,
      stopDistancePct: input.presets.stopDistancePct,
      targetDistancePct: input.presets.targetDistancePct,
      buyMoreUsd: input.presets.buyMoreUsd,
      openMarginUsd: input.presets.openMarginUsd,
      openLeverage: input.presets.openLeverage,
      swapUsd: input.presets.swapUsd,
    },
    today: new Date(input.now ?? Date.now()).toISOString().slice(0, 10),
  }

  const keyterms = [
    ...[...positions.values()].map((p) => p.symbol),
    ...input.watchlist.flatMap((i) => (i.kind === 'coin' ? [i.symbol] : [])),
    ...[...bets.values()].map((b) => b.outcome),
    ...COMMON_COINS,
    ...APP_TERMS,
  ]

  return {
    mode: portfolio.mode,
    snapshot,
    positions,
    bets,
    watching,
    shortcuts,
    rules: new Map((input.rules ?? []).map((r, i) => [`r${i + 1}`, r])),
    tradable,
    orders,
    apps,
    openOn,
    betOn,
    presets: input.presets,
    readOnly: input.readOnly,
    keyterms,
    account: (connectionId) => input.account?.(connectionId),
  }
}

// ── From the model's reading to something the lens can show ───────────────────

export type VoiceTicket =
  | TradeOrder
  /** A one-time price alert: on a coin (added to the watchlist if needed) or a watched market (price 0–1). */
  | { kind: 'alert'; coin: string | null; watchItemId: string | null; value: number }
  | { kind: 'shortcut'; actionId: string }
  /** A standing rule made by voice, saved on the tap. */
  | { kind: 'rule'; rule: ShortcutRule }
  /** One of the user's rules switched on or off by voice. */
  | { kind: 'ruleSwitch'; id: string; name: string; on: boolean }

/** What an answer is about, so a surface can add its own picture or button (Telegram's Today card). */
export type AnswerTopic = 'today' | 'money' | 'help' | 'pause'

export type VoiceOutcome =
  | { kind: 'answer'; lines: string[]; topic?: AnswerTopic; connectionId?: string; help?: HelpTopic }
  /** A coin's price that wasn't in the snapshot: looked up live. */
  | { kind: 'price'; symbol: string }
  | {
      kind: 'ticket'
      ticket: VoiceTicket
      title: string
      mode?: Mode
      label: string
      confirm: CardLine[]
      /** What Tap does on its review ("send", "set stop", "apply"); default "send". */
      verb?: string
      /** What it acts on, for the review's header ("NEAR", "bet"). */
      target?: string
      /** The Sending screen's line. */
      summary?: string
    }
  | { kind: 'refuse'; lines: string[] }
  /**
   * A new bet named in words: the server finds the market (a watched one, or
   * Polymarket's best match for the words), prices it, and makes the ticket.
   */
  | {
      kind: 'findBet'
      connectionId: string
      usd: number
      /** "Yes", "No", or the side they named. */
      outcome: string
      watched: { slug: string; tokenId: string } | null
      search: string | null
    }
  /**
   * Said from live state by the account itself (`refineVoice`), never by the
   * model: the day's change, money readiness, pausing alerts, Add money.
   */
  | { kind: 'today' }
  | { kind: 'money'; connectionId: string | null }
  | { kind: 'pause'; on: boolean }
  | { kind: 'addMoney'; connectionId: string }

const refuse = (...lines: string[]): VoiceOutcome => ({ kind: 'refuse', lines })

/** An answer line on the lens. */
const ANSWER_CHARS = 60

/** "No piano account; ask about a coin instead" reads as two lines on the lens, not one cut short. */
const clauses = (line: string) =>
  line
    .split(/(?<=[.;])\s+(?=\S)/)
    .map((part) => part.replace(/;$/, '').trim())
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))

const cleanLines = (lines: string[]) =>
  lines
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .flatMap(clauses)
    .slice(0, 2)
    .map((l) => (l.length > ANSWER_CHARS ? `${l.slice(0, ANSWER_CHARS - 1)}…` : l))

/** Whole percent from 1 to 100, or null if it isn't one. */
function percentOf(value: number | null, fallback: number): number | null {
  const v = Math.round(value ?? fallback)
  return v >= 1 && v <= 100 ? v : null
}

/** Whole dollars, more than 0 and at most VOICE.maxUsd, or null. */
function usdOf(value: number | null, fallback: number): number | null {
  const v = Math.round(value ?? fallback)
  return v >= 1 && v <= VOICE.maxUsd ? v : null
}

/**
 * "How do I…", in fixed words, so the lens, the website and Telegram say the
 * same thing. Two lines each, short enough for the lens.
 */
const HELP: Record<HelpTopic, [string, string]> = {
  connect: ['Connect apps on usesoba.xyz', 'Home, then Connect an app'],
  glasses: ['Link at usesoba.xyz/link', 'Type the code these glasses show'],
  telegram: ['Link Telegram in Settings', 'On usesoba.xyz, then Start in the bot'],
  add_money: ['Say “add money to” and the app', 'Or open the app, then Add money'],
  shortcuts: ['Shortcuts watch and act for you', 'Say “when ETH liq is under 5%…”'],
  calls: ['Forward a call to Sōba on Telegram', 'It shows here; tap to copy it'],
  practice: ['Practice is test money, Real is yours', 'Switch in the menu or on the website'],
  voice: ['Ask about P/L, prices or an app', 'Or say “close half my ETH”'],
}

/**
 * Apps said by name in what was heard ("Bybit", "hyper liquid"). The reader
 * matches words loosely and once took "Bybit" for the Binance account; the
 * app someone names is checked here, never swapped for another.
 */
export function spokenApps(heard: string): VenueId[] {
  const said = heard.toLowerCase()
  const compact = said.replace(/[^a-z]/g, '')
  return (Object.keys(VENUES) as VenueId[]).filter((id) => {
    const name = VENUES[id].name.toLowerCase().replace(/ wallet$/, '')
    return name.length >= 6
      ? compact.includes(name.replace(/[^a-z]/g, ''))
      : new RegExp(`\\b${name}\\b`).test(said)
  })
}

/** Why the app the reader picked isn't the one they named, or null when it is (or none was named). */
function wrongApp(heard: string | undefined, world: VoiceWorld, picked: VenueId | null): VoiceOutcome | null {
  const named = heard ? spokenApps(heard) : []
  if (!named.length || (picked && named.includes(picked))) return null
  const here = new Set([...world.apps.values()].map((a) => a.venue))
  const missing = named.find((id) => !here.has(id))
  if (missing)
    return refuse(`${VENUES[missing].name} isn’t connected here`, 'Connect it, or switch Real / Practice')
  return picked ? refuse('Didn’t catch which app', 'Say it again with the app’s name') : null
}

/**
 * Checks the model's reading against the user's real accounts and turns it into
 * an answer, a ticket with its read-back, or a plain reason it can't be done.
 * `priceNow` gives a coin's live price, for the alert's read-back.
 */
export function resolveIntent(
  intent: Intent,
  world: VoiceWorld,
  priceNow: (symbol: string) => number | null,
  /** What was said, to check an app named in it against the one the reader picked. */
  heard?: string,
): VoiceOutcome {
  switch (intent.kind) {
    case 'answer': {
      // A coin the reader named for its price is looked up live, whatever lines it wrote:
      // the live quote is the truth, the snapshot may not hold it.
      const symbol = intent.priceOf?.toUpperCase().replace(/[^A-Z0-9]/g, '')
      if (symbol) return { kind: 'price', symbol }
      const lines = cleanLines(intent.lines)
      if (lines.length) return { kind: 'answer', lines }
      return refuse('Didn’t get that', 'Try "how’s my PnL"')
    }
    case 'price': {
      const symbol = intent.priceOf?.toUpperCase().replace(/[^A-Z0-9]/g, '')
      return symbol ? { kind: 'price', symbol } : refuse('Didn’t get which coin', 'Try "what’s BTC at"')
    }
    case 'unclear': {
      const lines = cleanLines(intent.lines)
      return refuse(...(lines.length ? lines : ['Didn’t get that', 'Try "close half my ETH"']))
    }
    case 'action': {
      if (world.readOnly) return refuse('The demo is read-only', 'Link your own to trade')
      const a = intent.action
      // Verbs that act on a whole app: the one named is the one used.
      if (a && ['add_money', 'open', 'swap', 'move'].includes(a.verb)) {
        const wrong = wrongApp(heard, world, world.apps.get(a.ref)?.venue ?? null)
        if (wrong) return wrong
      }
      return resolveAction(intent, world, priceNow)
    }
    case 'alert':
      return world.readOnly
        ? refuse('The demo is read-only', 'Link your own to set alerts')
        : resolveAlert(intent, world, priceNow)
    case 'rule':
      return world.readOnly
        ? refuse('The demo is read-only', 'Link your own to make shortcuts')
        : resolveRule(intent.rule, world, priceNow)
    case 'today':
      return { kind: 'today' }
    case 'money': {
      const wrong = wrongApp(heard, world, (intent.app && world.apps.get(intent.app)?.venue) || null)
      if (wrong) return wrong
      if (!intent.app) return { kind: 'money', connectionId: null }
      const app = world.apps.get(intent.app)
      return app
        ? { kind: 'money', connectionId: app.connectionId }
        : refuse('Couldn’t find that app', 'Say its name, like “Bybit”')
    }
    case 'pause':
      return world.readOnly
        ? refuse('The demo is read-only', 'Link your own for alerts')
        : { kind: 'pause', on: intent.pause !== false }
    case 'help': {
      const topic = intent.help ?? 'voice'
      return { kind: 'answer', lines: [...HELP[topic]], topic: 'help', help: topic }
    }
  }
}

/**
 * A spoken rule ("when ETH liq is under 5%, close half") made into a real
 * shortcut and checked by the shared model, or a rule switched on or off. The
 * read-back says it back in two lines; the tap saves it. Anything the model
 * left out takes the same starting value the website's editor uses.
 */
function resolveRule(
  r: RuleIntent | null,
  world: VoiceWorld,
  priceNow: (symbol: string) => number | null,
): VoiceOutcome {
  if (!r) return refuse('Didn’t get the rule', 'Try “when ETH liq is under 5%, close half”')
  if (r.op !== 'make') {
    const rule = r.ref ? world.rules.get(r.ref) : undefined
    if (!rule) return refuse('Couldn’t find that shortcut', 'Say its name as on the website')
    const on = r.op === 'on'
    if (rule.on === on) return refuse(`“${rule.name}” is already ${on ? 'on' : 'off'}`)
    return {
      kind: 'ticket',
      ticket: { kind: 'ruleSwitch', id: rule.id, name: rule.name, on },
      title: 'Shortcuts',
      label: on ? 'Turn it on' : 'Turn it off',
      confirm: [
        { text: `Turn ${on ? 'on' : 'off'} “${rule.name}”?`, tone: 'bright' },
        { text: describeWhen(rule.when), tone: 'dim' },
      ],
    }
  }
  const coin = r.coin?.toUpperCase().replace(/[^A-Z0-9]/g, '') || undefined
  const side = r.side ?? undefined
  const op = r.above === false ? ('below' as const) : ('above' as const)
  let when: ShortcutWhen
  switch (r.when) {
    case 'liq':
      when = { k: 'liq', below: r.value ?? 5, coin, side }
      break
    case 'roi':
      when = { k: 'roi', op, pct: r.value ?? 30, coin, side }
      break
    case 'pnl':
      when = { k: 'pnl', op, usd: r.value ?? 100, coin, side }
      break
    case 'funding':
      when = { k: 'funding', aprPct: r.value ?? 50, coin, side }
      break
    case 'filled':
      when = { k: 'filled', coin }
      break
    case 'price': {
      if (!coin) return refuse('Which coin’s price?', 'Try “when BTC goes above 70k”')
      const value = r.value ?? null
      if (value === null)
        return refuse(`At what price for ${coin}?`, `Now about ${formatUsdPrice(priceNow(coin) ?? 0)}`)
      when = { k: 'price', coin, op, value }
      break
    }
    case 'move':
      when = {
        k: 'move',
        pct: r.value ?? 3,
        minutes: Math.round(r.minutes ?? 15),
        dir: r.above === true ? 'up' : r.above === false ? 'down' : 'either',
        coin,
      }
      break
    case 'odds':
      when = { k: 'odds', op: r.above === null ? 'moves' : op, cents: Math.round(r.value ?? 10) }
      break
    case 'balance':
      when = { k: 'balance', op: r.above === true ? 'above' : 'below', usd: r.value ?? 100 }
      break
    case 'phrase':
      if (!r.phrase?.trim()) return refuse('Which words should trigger it?', 'Try “when I say protect all”')
      when = { k: 'phrase', text: r.phrase.trim().toLowerCase(), coin }
      break
    default:
      return refuse('When should it happen?', 'Try “when ETH liq is under 5%”')
  }
  const amount = r.amount ?? null
  let action: ShortcutDo
  switch (r.do) {
    case 'close':
      action = { k: 'close', pct: amount ?? 50 }
      break
    case 'stop':
      action = { k: 'stop', pct: amount ?? 5 }
      break
    case 'target':
      action = { k: 'target', pct: amount ?? 10 }
      break
    case 'margin':
      action = { k: 'margin', usd: amount ?? 50 }
      break
    case 'swap':
      action = { k: 'swap', side: r.direction ?? 'buy', usd: amount ?? 100 }
      break
    case 'move':
      action = { k: 'move', to: r.to ?? 'perps', usd: amount ?? 100 }
      break
    case 'sellBet':
      action = { k: 'sellBet', pct: amount ?? 100 }
      break
    case 'buyBet':
      action = { k: 'buyBet', usd: amount ?? 10 }
      break
    case 'bulk':
      action = { k: 'bulk', which: r.which ?? 'protect' }
      break
    case 'stopToEntry':
    case 'cancel':
    case 'notify':
      action = { k: r.do }
      break
    default:
      action = { k: 'notify' }
  }
  const name = (r.name?.trim() || `${describeDo(action)}${coin ? ` · ${coin}` : ''}`).slice(0, 40)
  const checked = ShortcutRuleSchema.safeParse({
    name,
    when,
    do: action,
    repeat: r.once !== true,
    cooldownMin: SHORTCUTS.defaultCooldownMin,
  })
  if (!checked.success)
    return refuse(checked.error.issues[0]?.message ?? 'That rule doesn’t fit', 'Make it on the website')
  return {
    kind: 'ticket',
    ticket: { kind: 'rule', rule: checked.data },
    title: 'New shortcut',
    label: 'Save it',
    confirm: [
      { text: `When ${describeWhen(checked.data.when)}`, tone: 'bright' },
      {
        text: `→ ${describeDo(checked.data.do)}${checked.data.do.k === 'notify' ? '' : ', asks you first'}`,
        tone: 'normal',
      },
    ],
  }
}

function resolveAction(
  intent: Intent,
  world: VoiceWorld,
  priceNow: (symbol: string) => number | null,
): VoiceOutcome {
  const a = intent.action
  if (!a) return refuse('Didn’t get which one', 'Name the coin or the bet')

  if (a.verb === 'shortcut') {
    const s = world.shortcuts.get(a.ref)
    if (!s) return refuse('That isn’t on your glasses now')
    if (s.action.blocked) return refuse(...conditionLines(s.action.blocked))
    return {
      kind: 'ticket',
      ticket: { kind: 'shortcut', actionId: s.action.id },
      title: s.title,
      mode: s.mode,
      label: s.action.label,
      confirm: s.action.confirm,
    }
  }

  if (a.verb === 'bet') {
    if (!world.betOn) {
      const missing = availability(
        'polymarket',
        networkOf(world.mode),
        'bet',
        { state: 'none', allows: [], warnings: [] },
        'voice',
      ).condition!
      return refuse(...conditionLines(missing))
    }
    const off = voiceAvailability(world, world.betOn.connectionId, 'bet')
    if (off) return off
    const usd = usdOf(a.usd, world.presets.buyMoreUsd)
    if (usd === null) return refuse(`Say $${VOICE.maxUsd.toLocaleString('en-US')} or less`)
    const watched = a.ref ? world.watching.get(a.ref)?.item : undefined
    const slug = watched?.kind === 'market' ? /\/event\/([^/?#]+)/.exec(watched.url)?.[1] : undefined
    const search = a.market?.trim() || null
    if (!slug && !search) return refuse('Which market?', 'Say a few words, like “Fed in December”')
    return {
      kind: 'findBet',
      connectionId: world.betOn.connectionId,
      usd,
      outcome: a.outcome?.trim() || 'Yes',
      watched: slug && watched?.kind === 'market' ? { slug, tokenId: watched.tokenId } : null,
      search,
    }
  }

  if (a.verb === 'sell' || a.verb === 'buy_more') {
    const b = world.bets.get(a.ref)
    if (!b) return refuse('Couldn’t find that bet')
    const off = voiceAvailability(world, b.connectionId, 'bet')
    if (off) return off
    const blocked = checkPredictionAction(b)
    if (blocked) return refuse(...blocked)
    let action: PredictionAction
    if (a.verb === 'sell') {
      const percent = percentOf(a.percent, 100)
      if (percent === null) return refuse('Say a share from 1 to 100%')
      action = { kind: 'sell', tokenId: b.tokenId, percent }
    } else {
      const usd = usdOf(a.usd, world.presets.buyMoreUsd)
      if (usd === null) return refuse(`Say $${VOICE.maxUsd.toLocaleString('en-US')} or less`)
      action = { kind: 'buy', tokenId: b.tokenId, usd }
    }
    // The exact shares the read-back shows are the ones that sell.
    const exact = concreteBet(b, action)
    return {
      kind: 'ticket',
      ticket: { kind: 'prediction', connectionId: b.connectionId, action: exact },
      title: VENUES[b.venue].name,
      target: 'bet',
      mode: b.mode,
      ...predictionWords(b, exact, world.account(b.connectionId)),
    }
  }

  if (a.verb === 'add_money') {
    const app = world.apps.get(a.ref)
    if (!app) return refuse('Which app?', 'Say “add money to” and its name')
    return { kind: 'addMoney', connectionId: app.connectionId }
  }

  if (a.verb === 'open') return resolveOpen(a, world, priceNow)
  if (a.verb === 'swap') return resolveSwap(a, world, priceNow)
  if (a.verb === 'move') return resolveMove(a, world)

  if (a.verb === 'cancel_order') {
    const o = world.orders.get(a.ref)
    if (!o) return refuse('Couldn’t find that order', 'It may have filled')
    const off = voiceAvailability(world, o.connectionId, 'cancel')
    if (off) return off
    return {
      kind: 'ticket',
      ticket: { kind: 'cancel', connectionId: o.connectionId, order: o },
      title: VENUES[o.venue].name,
      mode: o.mode,
      ...cancelWords(o, world.account(o.connectionId)),
    }
  }

  const p = world.positions.get(a.ref)
  if (!p) return refuse('Couldn’t find that position')

  const target = { instrument: p.instrument, side: p.side } as const
  let action: VenueAction
  switch (a.verb) {
    case 'close': {
      const percent = percentOf(a.percent, 100)
      if (percent === null) return refuse('Say a share from 1 to 100%')
      action = { ...target, kind: 'close', percent }
      break
    }
    case 'add_margin':
    case 'remove_margin': {
      const usd = usdOf(a.usd, world.presets.marginStepUsd)
      if (usd === null) return refuse(`Say $${VOICE.maxUsd.toLocaleString('en-US')} or less`)
      action = { ...target, kind: 'margin', deltaUsd: a.verb === 'add_margin' ? usd : -usd }
      break
    }
    case 'set_stop': {
      // A stop already there is the first thing to say, whatever distance was asked for.
      const existing = checkVenueAction(p, { ...target, kind: 'stop', distancePct: STOP_RANGE_PCT.min })
      if (existing) return refuse(...existing)
      const pct = Math.round((a.stopPct ?? world.presets.stopDistancePct) * 10) / 10
      if (!(pct >= STOP_RANGE_PCT.min && pct <= STOP_RANGE_PCT.max))
        return refuse(`Say a stop up to ${STOP_RANGE_PCT.max}% away`)
      action = { ...target, kind: 'stop', distancePct: pct }
      break
    }
    case 'clear_stop':
      action = { ...target, kind: 'clearStop' }
      break
    case 'set_target':
    case 'clear_target': {
      if (p.venue !== 'hyperliquid')
        return refuse('Targets are set on Hyperliquid', `Set it in ${VENUES[p.venue].name}`)
      if (a.verb === 'clear_target') {
        action = { ...target, kind: 'clearTarget' }
        break
      }
      const existing = checkVenueAction(p, { ...target, kind: 'target', distancePct: 1 })
      if (existing) return refuse(...existing)
      const pct = Math.round((a.targetPct ?? world.presets.targetDistancePct) * 10) / 10
      if (!(pct >= 0.1 && pct <= OPEN.maxDistancePct))
        return refuse(`Say a target up to ${OPEN.maxDistancePct}% away`)
      action = { ...target, kind: 'target', distancePct: pct }
      break
    }
    case 'set_leverage': {
      const leverage = Math.round(a.leverage ?? 0)
      if (!(leverage >= 1 && leverage <= OPEN.maxLeverage))
        return refuse(`Say a leverage from 1 to ${OPEN.maxLeverage}x`)
      action = { ...target, kind: 'leverage', leverage }
      break
    }
    default:
      return refuse('Didn’t get that', 'Try "close half my ETH"')
  }
  const off = voiceAvailability(world, p.connectionId, actionForVenue(action))
  if (off) return off
  const blocked = checkVenueAction(p, action)
  if (blocked) return refuse(...blocked)
  // The exact size and trigger the read-back shows are the ones that run.
  const exact = concreteAction(p, action)
  return {
    kind: 'ticket',
    ticket: { kind: 'venue', connectionId: p.connectionId, action: exact },
    title: VENUES[p.venue].name,
    target: p.symbol,
    mode: p.mode,
    ...venueWords(p, exact, world.account(p.connectionId)),
  }
}

/**
 * "Long BTC 5x with $50": a market order on the first app that can open
 * trades, with the stop and target the user said, or their presets. The stop
 * and target are kept as distances and placed from the price on that app's own
 * network when it runs.
 */
function resolveOpen(
  a: NonNullable<Intent['action']>,
  world: VoiceWorld,
  priceNow: (symbol: string) => number | null,
): VoiceOutcome {
  const named = a.ref ? world.apps.get(a.ref) : undefined
  if (a.ref && !named) return refuse('That app is no longer connected', 'Connect it again')
  const on = named ?? world.openOn
  if (!on) return refuse('Connect an app to trade', 'Connect')
  const off = voiceAvailability(world, on.connectionId, 'open')
  if (off) return off
  const symbol = a.symbol?.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (!symbol) return refuse('Say which coin', 'Like "long BTC"')
  if (!a.side) return refuse('Long or short?', `Like "long ${symbol}"`)
  const price = priceNow(symbol)
  if (price === null) return refuse(`${symbol} isn’t on Hyperliquid`)
  const margin = usdOf(a.usd, world.presets.openMarginUsd)
  if (margin === null) return refuse(`Say $${VOICE.maxUsd.toLocaleString('en-US')} or less`)
  const leverage = Math.round(a.leverage ?? world.presets.openLeverage)
  if (!(leverage >= 1 && leverage <= OPEN.maxLeverage))
    return refuse(`Say a leverage from 1 to ${OPEN.maxLeverage}x`)
  const stopPct = a.stopPct ?? world.presets.stopDistancePct
  const targetPct = a.targetPct ?? world.presets.targetDistancePct
  if (!(stopPct > 0 && stopPct < 100) || !(targetPct > 0 && targetPct <= OPEN.maxDistancePct))
    return refuse('Say a stop and target in percent')
  const up = a.side === 'long' ? 1 : -1
  const order: OpenOrder = {
    symbol,
    side: a.side,
    sizeUsd: margin * leverage,
    leverage,
    marginMode: 'cross',
    orderType: 'market',
    stop: price * (1 - (up * stopPct) / 100),
    takeProfit: price * (1 + (up * targetPct) / 100),
    protectPct: { stop: stopPct, target: targetPct },
  }
  return {
    kind: 'ticket',
    ticket: { kind: 'open', connectionId: on.connectionId, order },
    title: VENUES[on.venue].name,
    mode: on.mode,
    ...openWords(order, {
      mark: price,
      venue: on.venue,
      mode: on.mode,
      account: world.account(on.connectionId),
    }),
  }
}

/**
 * "Swap half my ETH to USDC", "buy $20 of HYPE": a swap on one app, sized in
 * dollars or as a share of what's held. The engine words it again with the
 * venue's own price and holdings before it reaches the read-back.
 */
function resolveSwap(
  a: NonNullable<Intent['action']>,
  world: VoiceWorld,
  priceNow: (symbol: string) => number | null,
): VoiceOutcome {
  const coin = a.symbol?.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  if (!coin) return refuse('Say which coin', 'Like "buy $20 of HYPE"')
  if (a.ref && !world.apps.has(a.ref)) return refuse('That app is no longer connected', 'Connect it again')
  const swappers = [...world.apps.values()]
    .filter((c) => c.spot && PROVIDER[c.venue].actions.includes('swap'))
    .sort((a, b) => Number(b.can.includes('swap')) - Number(a.can.includes('swap')))
  const app =
    world.apps.get(a.ref) ??
    swappers.find((c) => c.holdings.some((h) => h.asset === coin)) ??
    swappers.find((c) => c.spot?.coins.includes(coin)) ??
    swappers[0]
  const off = app && voiceAvailability(world, app.connectionId, 'swap')
  if (off) return off
  if (!app?.spot || !app.can.includes('swap'))
    return refuse('Sōba can’t swap here', 'Turn on spot trading for the key')
  const selling = a.direction === 'sell'
  // A wallet swaps on one network: the one they named, else where what's sold sits, else one listing the coin.
  const networks = app.spot.networks
  const named = (a.network ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const network = networks
    ? (networks.find(
        (n) =>
          named &&
          (n.key.replace(/-/g, '') === named ||
            n.name
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '')
              .startsWith(named)),
      ) ??
      [...networks]
        .filter((n) => n.coins.includes(coin))
        .sort(
          (x, y) =>
            (app.holdings.find((h) => h.network === y.name && h.asset === (selling ? coin : y.quote))
              ?.valueUsd ?? 0) -
            (app.holdings.find((h) => h.network === x.name && h.asset === (selling ? coin : x.quote))
              ?.valueUsd ?? 0),
        )[0] ??
      null)
    : null
  if (networks && !network)
    return refuse(`${coin} doesn’t swap from ${VENUES[app.venue].name}`, 'Pick another coin')
  const quote = network?.quote ?? app.spot.quote
  if (STABLE.has(coin)) return refuse(`Say a coin to swap with ${quote}`, 'Like "swap half my ETH to USDC"')
  const from = app.holdings.find(
    (h) => h.asset === (selling ? coin : quote) && (!network || h.network === network.name),
  )
  let amountUsd: number | null
  if (a.percent !== null) {
    const percent = percentOf(a.percent, 100)
    if (percent === null) return refuse('Say a share from 1 to 100%')
    if (!from)
      return refuse(
        `No ${selling ? coin : quote} on ${network ? network.name : `${VENUES[app.venue].name} spot`}`,
      )
    amountUsd = Math.floor(from.valueUsd * percent) / 100
  } else amountUsd = usdOf(a.usd, world.presets.swapUsd)
  if (amountUsd === null || amountUsd > SWAP.maxUsd)
    return refuse(`Say $${SWAP.maxUsd.toLocaleString('en-US')} or less`)
  if (amountUsd < SWAP.minUsd)
    return refuse(`At least $${SWAP.minUsd} a swap`, `That was $${amountUsd.toFixed(2)}`)
  const price = selling && from && from.amount > 0 ? from.valueUsd / from.amount : priceNow(coin)
  if (price === null) return refuse(`No price for ${coin} right now`)
  const order: SwapOrder = selling
    ? { sell: coin, buy: quote, amountUsd, ...(network ? { network: network.key } : {}) }
    : { sell: quote, buy: coin, amountUsd, ...(network ? { network: network.key } : {}) }
  if (network?.nativeOnly && !selling)
    return refuse(`On ${network.name}, only ${coin} sells`, `Say "sell ${coin}" instead`)
  return {
    kind: 'ticket',
    ticket: { kind: 'swap', connectionId: app.connectionId, order, quote },
    title: VENUES[app.venue].name,
    mode: app.mode,
    ...(network
      ? walletLensSwapWords(order, {
          quote,
          price,
          wallet: VENUES[app.venue].name,
          network: network.name,
          // Buying with a token: allowed first, then swapped (TON never asks twice).
          prompts: !selling && network.key !== 'ton' ? 2 : 1,
        })
      : swapWords(order, { price, quote, venue: app.venue, mode: app.mode })),
  }
}

/** "Move $50 to spot": the quote coin between spot and perps on one app, never anywhere else. */
function resolveMove(a: NonNullable<Intent['action']>, world: VoiceWorld): VoiceOutcome {
  if (a.ref && !world.apps.has(a.ref)) return refuse('That app is no longer connected', 'Connect it again')
  const movers = [...world.apps.values()]
    .filter((c) => PROVIDER[c.venue].actions.includes('move'))
    .sort((a, b) => Number(b.can.includes('move')) - Number(a.can.includes('move')))
  const app = world.apps.get(a.ref) ?? movers[0]
  const off = app && voiceAvailability(world, app.connectionId, 'move')
  if (off) return off
  if (!app?.can.includes('move'))
    return refuse('Sōba can’t move money here', 'Hyperliquid and Binance Mainnet can')
  if (!a.to) return refuse('To spot or to perps?', 'Like "move $50 to spot"')
  const amountUsd = usdOf(a.usd, world.presets.swapUsd)
  if (amountUsd === null) return refuse(`Say $${VOICE.maxUsd.toLocaleString('en-US')} or less`)
  const order: TransferOrder = { to: a.to, amountUsd }
  return {
    kind: 'ticket',
    ticket: { kind: 'transfer', connectionId: app.connectionId, order },
    title: VENUES[app.venue].name,
    mode: app.mode,
    ...transferWords(order, { quote: app.spot?.quote ?? 'USDC', venue: app.venue, mode: app.mode }),
  }
}

const STABLE = new Set(['USDC', 'USDT', 'USD', 'FDUSD'])

function resolveAlert(
  intent: Intent,
  world: VoiceWorld,
  priceNow: (symbol: string) => number | null,
): VoiceOutcome {
  const a = intent.alert
  if (!a || !(a.price > 0)) return refuse('Say a price for the alert')
  const watched = a.ref ? world.watching.get(a.ref) : undefined

  if (watched?.item.kind === 'market') {
    const value = a.price / 100
    if (!(value > 0 && value < 1)) return refuse('Odds go from 1¢ to 99¢')
    const now = watched.quote?.price ?? null
    if (now === null) return refuse('No odds yet', 'Try again in a moment')
    if (value === now) return refuse('That’s the odds now', 'Pick a line above or below')
    const item = watched.item
    return {
      kind: 'ticket',
      ticket: { kind: 'alert', coin: null, watchItemId: item.id, value },
      title: 'Alerts',
      label: 'Set alert',
      confirm: [
        {
          text: `Alert when ${item.outcome} ${value > now ? 'rises to' : 'falls to'} ${formatCents(value)}`,
          tone: 'bright',
        },
        { text: `Now ${formatCents(now)} ${GLYPH.dot} once, then it rests`, tone: 'normal' },
        { text: item.title, tone: 'dim' },
      ],
    }
  }

  const symbol = (watched?.item.kind === 'coin' ? watched.item.symbol : a.symbol)
    ?.toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  if (!symbol) return refuse('Say which coin', 'Like "alert me if BTC hits 70k"')
  const now = priceNow(symbol)
  if (now === null) return refuse(`${symbol} isn’t on Hyperliquid`, 'Alerts follow Hyperliquid prices')
  if (a.price === now) return refuse('That’s the price now', 'Pick a line above or below')
  return {
    kind: 'ticket',
    ticket: { kind: 'alert', coin: symbol, watchItemId: null, value: a.price },
    title: 'Alerts',
    label: 'Set alert',
    confirm: [
      {
        text: `Alert when ${symbol} ${a.price > now ? 'rises to' : 'falls to'} ${formatUsdPrice(a.price)}`,
        tone: 'bright',
      },
      { text: `Now ${formatUsdPrice(now)} ${GLYPH.dot} once, then it rests`, tone: 'normal' },
      { text: 'On your glasses and in Activity', tone: 'dim' },
    ],
  }
}

/** The card a spoken command leaves on the lens: what was heard sits at the bottom, dim. */
export function voiceCard(input: {
  id: string
  title?: string
  mode?: Mode
  lines: CardLine[]
  heard: string
  action?: CardAction
  /** What its review acts on ("NEAR", "bet"), for the header. */
  target?: string
}): Card {
  const heard = input.heard.length > 44 ? `${input.heard.slice(0, 43)}…` : input.heard
  return {
    id: input.id,
    kind: 'notice',
    title: input.title ?? `Ask ${APP.name}`,
    mode: input.mode,
    body: heard ? [...input.lines.slice(0, 3), { text: `"${heard}"`, tone: 'dim' }] : input.lines.slice(0, 4),
    actions: input.action ? [input.action] : [],
    ...(input.target ? { target: input.target } : {}),
  }
}

function voiceAvailability(world: VoiceWorld, connectionId: string, action: Action): VoiceOutcome | null {
  const conn = [...world.apps.values()].find((c) => c.connectionId === connectionId)
  if (!conn) return refuse('That app is no longer connected', 'Connect it again')
  const result = availability(conn.venue, networkOf(conn.mode), action, conn.login, 'voice')
  return result.allowed ? null : refuse(...conditionLines(result.condition))
}
