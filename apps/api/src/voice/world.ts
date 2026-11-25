import {
  APP,
  type Card,
  type CardAction,
  type CardLine,
  GLYPH,
  type Mode,
  modeLabelFor,
  type Portfolio,
  type Presets,
  VENUES,
  VOICE,
  type WatchItem,
  type WatchQuote,
} from '@soba/core'
import { compactUsd, formatCents } from '@soba/glass-format'
import { formatUsdPrice } from '../cards/numbers'
import { venueWords } from '../cards/positions'
import { predictionTradable, predictionWords } from '../cards/predictions'
import type { CoinContext } from '../nansen/context'
import type { Position, PredictionAction, PredictionPosition, VenueAction } from '../venues/types'
import type { Intent } from './intent'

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
  /** What the model reads. */
  snapshot: Record<string, unknown>
  positions: Map<string, Position>
  bets: Map<string, PredictionPosition>
  watching: Map<string, { item: WatchItem; quote: WatchQuote | undefined }>
  shortcuts: Map<string, Shortcut>
  /** Connections Sōba can trade on from the glasses. */
  tradable: Set<string>
  presets: Presets
  readOnly: boolean
  /** Words the speech model should expect: the user's coins and apps. */
  keyterms: string[]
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
  presets: Presets
  readOnly: boolean
  now?: number
  /** A coin's last 24 hours from Nansen, when already read (never spends a credit here). */
  marketOf?: (symbol: string) => CoinContext | null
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

  for (const c of portfolio.connections) {
    if (c.canTrade) tradable.add(c.connectionId)
    for (const p of c.positions) positions.set(`p${positions.size + 1}`, p)
    for (const b of c.predictions) bets.set(`b${bets.size + 1}`, b)
  }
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
        : 'Practice (test money)',
    totals: {
      valueUsd: portfolio.totals.valueUsd === null ? null : money(portfolio.totals.valueUsd),
      openPnlUsd: money(portfolio.totals.pnlUsd),
      positions: portfolio.totals.positions,
      bets: portfolio.totals.predictions,
      apps: portfolio.totals.apps,
    },
    apps: portfolio.connections.map((c) => ({
      app: appName(c.venue, c.mode),
      valueUsd: c.valueUsd === null ? null : money(c.valueUsd),
      freeUsd: c.freeUsd === null ? null : money(c.freeUsd),
      openPnlUsd: money(c.pnlUsd),
      status: c.health === 'error' ? `not updating: ${c.lastError ?? 'error'}` : c.health,
      canTrade: tradable.has(c.connectionId),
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
    shortcuts: [...shortcuts].map(([ref, s]) => ({ ref, does: s.action.label, on: s.title })),
    presets: {
      closePercents: input.presets.closePercents,
      marginStepUsd: input.presets.marginStepUsd,
      stopDistancePct: input.presets.stopDistancePct,
      buyMoreUsd: input.presets.buyMoreUsd,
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
    snapshot,
    positions,
    bets,
    watching,
    shortcuts,
    tradable,
    presets: input.presets,
    readOnly: input.readOnly,
    keyterms,
  }
}

// ── From the model's reading to something the lens can show ───────────────────

export type VoiceTicket =
  | { kind: 'venue'; connectionId: string; action: VenueAction }
  | { kind: 'prediction'; connectionId: string; action: PredictionAction }
  /** A one-time price alert: on a coin (added to the watchlist if needed) or a watched market (price 0–1). */
  | { kind: 'alert'; coin: string | null; watchItemId: string | null; value: number }
  | { kind: 'shortcut'; actionId: string }

export type VoiceOutcome =
  | { kind: 'answer'; lines: string[] }
  /** A coin's price that wasn't in the snapshot: looked up live. */
  | { kind: 'price'; symbol: string }
  | {
      kind: 'ticket'
      ticket: VoiceTicket
      title: string
      mode?: Mode
      label: string
      confirm: CardLine[]
    }
  | { kind: 'refuse'; lines: string[] }

const refuse = (...lines: string[]): VoiceOutcome => ({ kind: 'refuse', lines })

const MAX_STOP_PCT = 50
const MIN_STOP_PCT = 0.1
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
 * Checks the model's reading against the user's real accounts and turns it into
 * an answer, a ticket with its read-back, or a plain reason it can't be done.
 * `priceNow` gives a coin's live price, for the alert's read-back.
 */
export function resolveIntent(
  intent: Intent,
  world: VoiceWorld,
  priceNow: (symbol: string) => number | null,
): VoiceOutcome {
  switch (intent.kind) {
    case 'answer': {
      const lines = cleanLines(intent.lines)
      if (lines.length) return { kind: 'answer', lines }
      const symbol = intent.priceOf?.toUpperCase().replace(/[^A-Z0-9]/g, '')
      if (symbol) return { kind: 'price', symbol }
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
    case 'action':
      return world.readOnly
        ? refuse('The demo is read-only', 'Link your own to trade')
        : resolveAction(intent, world)
    case 'alert':
      return world.readOnly
        ? refuse('The demo is read-only', 'Link your own to set alerts')
        : resolveAlert(intent, world, priceNow)
  }
}

function resolveAction(intent: Intent, world: VoiceWorld): VoiceOutcome {
  const a = intent.action
  if (!a) return refuse('Didn’t get which one', 'Name the coin or the bet')

  if (a.verb === 'shortcut') {
    const s = world.shortcuts.get(a.ref)
    if (!s) return refuse('That isn’t on your glasses now')
    return {
      kind: 'ticket',
      ticket: { kind: 'shortcut', actionId: s.action.id },
      title: s.title,
      mode: s.mode,
      label: s.action.label,
      confirm: s.action.confirm,
    }
  }

  if (a.verb === 'sell' || a.verb === 'buy_more') {
    const b = world.bets.get(a.ref)
    if (!b) return refuse('Couldn’t find that bet')
    if (!predictionTradable(b)) {
      return refuse(
        b.mode === 'live' ? 'Trading is off for this bet' : 'Practice bets are read-only',
        b.redeemable ? 'It won: redeem it on Polymarket' : 'Turn on trading on the website',
      )
    }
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
    return {
      kind: 'ticket',
      ticket: { kind: 'prediction', connectionId: b.connectionId, action },
      title: VENUES[b.venue].name,
      mode: b.mode,
      ...predictionWords(b, action),
    }
  }

  const p = world.positions.get(a.ref)
  if (!p) return refuse('Couldn’t find that position')
  if (!world.tradable.has(p.connectionId)) {
    return refuse(`${VENUES[p.venue].name} is read-only here`, 'Approve Sōba on the website to trade')
  }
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
      if (p.marginMode !== 'isolated') {
        return refuse(`${p.symbol} uses cross margin`, 'Margin moves on isolated ones only')
      }
      const usd = usdOf(a.usd, world.presets.marginStepUsd)
      if (usd === null) return refuse(`Say $${VOICE.maxUsd.toLocaleString('en-US')} or less`)
      action = { ...target, kind: 'margin', deltaUsd: a.verb === 'add_margin' ? usd : -usd }
      break
    }
    case 'set_stop': {
      if (p.stopPrice !== null) {
        return refuse(`${p.symbol} has a stop at ${formatUsdPrice(p.stopPrice)}`, 'Clear it first')
      }
      const pct = Math.round((a.stopPct ?? world.presets.stopDistancePct) * 10) / 10
      if (!(pct >= MIN_STOP_PCT && pct <= MAX_STOP_PCT))
        return refuse(`Say a stop up to ${MAX_STOP_PCT}% away`)
      action = { ...target, kind: 'stop', distancePct: pct }
      break
    }
    case 'clear_stop':
      if (p.stopPrice === null) return refuse(`${p.symbol} has no stop to clear`)
      action = { ...target, kind: 'clearStop' }
      break
  }
  return {
    kind: 'ticket',
    ticket: { kind: 'venue', connectionId: p.connectionId, action },
    title: VENUES[p.venue].name,
    mode: p.mode,
    ...venueWords(p, action),
  }
}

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
}): Card {
  const heard = input.heard.length > 44 ? `${input.heard.slice(0, 43)}…` : input.heard
  return {
    id: input.id,
    kind: 'notice',
    title: input.title ?? `${APP.name} ${GLYPH.dot} voice`,
    mode: input.mode,
    body: heard ? [...input.lines.slice(0, 3), { text: `"${heard}"`, tone: 'dim' }] : input.lines.slice(0, 4),
    hint: input.action ? 'tap to confirm · double-tap cancel' : 'double-tap to go back',
    actions: input.action ? [input.action] : [],
  }
}
