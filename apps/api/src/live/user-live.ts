import { randomUUID } from 'node:crypto'
import {
  ACTIONS,
  type Action,
  ALERTS,
  type AlertSettings,
  APP,
  askWhere,
  availability,
  type BetEvent,
  type BetMarket,
  BULK,
  type BulkKind,
  type Card,
  type CardAction,
  type CardLine,
  type ConnectionHealth,
  conditionLines,
  DECK,
  DEFAULT_GLASSES_SETTINGS,
  describeShortcut,
  EARN,
  type EarnProduct,
  type EntryGo,
  FUND_LINKS,
  type FundRoute,
  type FundView,
  GLYPH,
  HISTORY,
  LENS,
  LIVE,
  lensFixLine,
  lensSwapNetwork,
  type MicSource,
  MOVE_AT_APP,
  type Mode,
  type MoneyState,
  type MoneyView,
  modeLabelFor,
  NANSEN,
  networkOf,
  type PerpMarket,
  type Portfolio,
  type PortfolioConnection,
  PRESET_CHOICES,
  PROVIDER,
  readiness,
  readinessLines,
  readinessShort,
  SHORTCUTS,
  type Shortcut,
  type ShortcutOutcome,
  type ShortcutSummary,
  type SpotChartRange,
  type SpotPoint,
  type Surface,
  SWAP,
  stateOf,
  supportsNetwork,
  type TicketView,
  type Tips,
  type TradeReceipt,
  type TradeRequest,
  VENUE_ORDER,
  VENUES,
  type VenueId,
  VOICE,
  type WatchItem,
  type WatchQuote,
} from '@soba/core'
import {
  exactQty,
  fitFirst,
  formatCents,
  formatMarketPrice,
  lensSafe,
  sameQty,
  signedPct,
} from '@soba/glass-format'
import { getAddress, isAddress } from 'viem'
import { checkPriceAlerts, directionFor, type Trigger } from '../alerts/rules'
import { callEvents } from '../calls/events'
import { armedCalls, type CallRow, claimCallResult, settleCall } from '../calls/repo'
import { refreshStatus } from '../calls/status'
import { headline, ticketFromRow } from '../calls/text'
import { accountCard } from '../cards/accounts'
import {
  type AlertText,
  alertCard,
  clockTime,
  describeTrigger,
  MUTE_ACTION,
  UNMUTE_ACTION,
  unmuteAction,
} from '../cards/alerts'
import { type AppMain, appCard } from '../cards/apps'
import {
  betAction,
  betName,
  betPriceMoved,
  betRefusal,
  betWords,
  decodeBet,
  limitShares,
  pickSpokenBet,
  pickSpokenEvent,
  readBetReview,
  trendingBetsCard,
} from '../cards/bets'
import {
  type CopyVenue,
  callCard,
  copyLeverage,
  decodeCopy,
  decodeIgnore,
  missedReason,
} from '../cards/calls'
import { buildDeck, type DeckUser, deviceCard, otherModeCard, resultCard } from '../cards/deck'
import { decodeEarnLens, EARN_PARTS, earningCard, earnLabel, earnWords, encodeEarnLens } from '../cards/earn'
import { needsCard } from '../cards/needs'
import { formatQty, formatUsd, formatUsdPrice, signedUsd } from '../cards/numbers'
import {
  cancelWords,
  checkOpenTerms,
  decodeCancel,
  decodeOpen,
  encodeCancel,
  encodeOpen,
  LIMIT_STEPS,
  openTerms,
  openWords,
  presetOpen,
} from '../cards/open'
import {
  byUrgency,
  decodeAction,
  estPnl,
  hitPnl,
  liveSessionCard,
  nearChoices,
  pnlWords,
  positionCard,
  positionCardId,
  presetSpread,
  venueWords,
  withVariants,
} from '../cards/positions'
import {
  betChartFits,
  byPredictionUrgency,
  decodePredictionAction,
  predictionCard,
  predictionCardId,
  predictionWords,
} from '../cards/predictions'
import {
  decodeMove,
  decodeSwap,
  encodeMove,
  encodeSwap,
  swapWords,
  transferWords,
  walletLensSwapWords,
  walletSendWords,
  walletSwapWords,
} from '../cards/swap'
import { walletCard } from '../cards/wallet'
import { betWatchCards, watchlistCard } from '../cards/watch'
import {
  type ConnectionRow,
  liveConnections,
  logActivity,
  markOrderCancelled,
  mergeConnectionMeta,
  recentAlertKeys,
  setConnectionHealth,
  updateActivity,
} from '../connections/repo'
import { isDemoUser } from '../demo/constants'
import { isServerWallet, testReceiveNetwork, walletName } from '../demo/wallet'
import { hub } from '../gateway/hub'
import type { ActivityLookups } from '../glasses/activity'
import { recordValue } from '../history/store'
import { betMarketOf, betQuote, listBets } from '../market/bets'
import { coins } from '../market/coins'
import { positionChart, predictionChart, warmBetCharts, warmPositionCharts } from '../market/lens-chart'
import { type MarketInfo, marketInfo } from '../market/markets'
import { perpList } from '../market/perps'
import type { MoneyJob } from '../money/book'
import { MoneyDesk } from '../money/desk'
import { decodeFund, encodeFund, type FundAction, fundWords } from '../money/fund'
import { newClientRef } from '../money/pipeline'
import { unsettledRows } from '../money/reconcile'
import { cachedContext, contextCard, warmContext } from '../nansen/context'
import { type WalletMove, walletMoveWords } from '../nansen/move'
import { type AlertPrefs, getAlertPrefs, getViewMode, setGlassesSettings, setMuted } from '../settings'
import { shortcutEvents } from '../shortcuts/events'
import {
  type FireWords,
  fireWords,
  type Proposal,
  type ProposeContext,
  planProposal,
} from '../shortcuts/propose'
import {
  createShortcut,
  listShortcuts,
  markShortcutFired,
  ShortcutLimitError,
  updateShortcut,
} from '../shortcuts/repo'
import {
  checkFill,
  checkShortcuts,
  newShortcutMemory,
  type ShortcutFire,
  type ShortcutTarget,
  samplePrice,
  warmPrices,
} from '../shortcuts/rules'
import type { MessageRef } from '../telegram/api'
import { telegramNotice } from '../telegram/notify'
import { linkForUser } from '../telegram/repo'
import { sendCallResult } from '../telegram/results'
import { settleTelegramProposal, telegramProposal } from '../telegram/shortcuts'
import {
  actionForOrder,
  actionForVenue,
  checkOpenOrder,
  checkPredictionAction,
  checkVenueAction,
  earnUsd,
  entryRefusal,
  overLimit,
  riskUsd,
  type TradeOrder,
  venueActionLabel,
} from '../trade/orders'
import {
  afterStep,
  betStillReviewed,
  bulkTerms,
  checkBetTerms,
  checkBulkTerms,
  checkPositionTerms,
  checkProposalOrders,
  concreteAction,
  concreteBet,
  reviewPrice,
  sealTerms,
  showPrice,
  showQty,
  stillReviewed,
  unsealTerms,
  venuePrice,
  venueSize,
} from '../trade/terms'
import { TicketBook } from '../trade/tickets'
import { houseSecret } from '../try/house'
import { claimSharedCoin, sharedHouseLogin } from '../try/shared-holds'
import { readSecret } from '../vault'
import { PRACTICE_TOP_UP } from '../venues/cex/fund'
import { info, midPrice } from '../venues/hyperliquid/clients'
import { HL_NOT_APPROVED } from '../venues/hyperliquid/open'
import { marketHistory } from '../venues/hyperliquid/swap'
import { odds } from '../venues/polymarket/odds'
import { currentTradingAvailability } from '../venues/polymarket/region'
import { openWatch } from '../venues/registry'
import type {
  AccountSnapshot,
  ActionResult,
  BetOrder,
  EarnOrder,
  Fill,
  OpenOrder,
  OpenResult,
  Position,
  PredictionAction,
  SwapOrder,
  TransferOrder,
  VenueAction,
  VenueOrder,
  VenueWatch,
  WatchPriority,
} from '../venues/types'
import { type Intent, intentAvailable, readIntent } from '../voice/intent'
import { recheckAgent } from './agent-check'
import { geographicRefusal, loginOf } from './login'

/** The money menu's names and words (final spec, "System menu" and "Read-back"). */
const BULK_NAME: Record<BulkKind, string> = {
  protect: 'Protect',
  lock: 'Add entry stops',
  close: 'Close all positions',
}
const BULK_NOTHING: Record<BulkKind, string> = {
  protect: 'Every position has a stop',
  lock: 'No winning position without a stop',
  close: 'No open positions',
}
const BULK_DONE: Record<BulkKind, string> = {
  protect: 'Added stops to',
  lock: 'Added entry stops to',
  close: 'Closed',
}

/** An Activity row a restart left Sending or Unknown, as `money/reconcile.ts` lists them. */
export interface CutOffSend {
  id: string
  connectionId: string
  venue: VenueId
  mode: Mode
  kind: string
  summary: string
  detail: Record<string, unknown>
  createdAt: Date
}

/**
 * What a tap did: its Result's words, what it acted on ("NEAR", "perps"),
 * its Activity record, or (`changed`) nothing at all because the reviewed
 * terms no longer hold: the new review to read again.
 */
export interface Executed {
  result: ActionResult
  /** Where the money action stands (`money.ts`): an Unknown settles later, in its Activity row. */
  state?: MoneyState
  /** The old name for what it acted on, kept for callers that only show a title. */
  title: string
  target?: string
  mode?: Mode
  record?: string
  /** Its Activity record couldn't be saved: the Result says "History not confirmed". */
  unsaved?: boolean
  changed?: { card: Card; actionId: string }
}
/** "Opened 0.01 BTC long" said of an order that added to a long: "Added 0.01 BTC to your long". */
function addedWords(headline: string): string {
  return headline.replace(/^Opened (\S+) (\S+) (long|short)$/, 'Added $1 $2 to your $3')
}

/** How often an app's "New trade" list re-reads its network's busiest coins. */
const LENS_TOP_COINS_MS = 10 * 60_000
/** Coins in an app's "New trade" list, at most. */
const LENS_PICKS = 6
/** Money actions checked against what's free before they're reviewed or sent. */
const SPENDS_MONEY: ReadonlySet<Action> = new Set<Action>(['open', 'margin', 'bet', 'copy-call'])
/** Sends that spend money where the app trades: a refusal for lack of it is said in readiness's words. */
const SPENDING_KINDS: ReadonlySet<string> = new Set(['open', 'copy', 'margin', 'buy', 'bet'])
/** The apps' own ways of saying there isn't enough money (CCXT, Binance -2019, Bybit 110007, OKX 51008). */
const NO_MONEY =
  /insufficient|not enough (free )?(margin|cash|usdt|usdc|balance|money)|margin is insufficient|-2019\b|110007|110004|51008|balance (is )?not enough/i
/** Hyperliquid's smallest order, in dollars ("Order must have minimum value of $10"). */
const HL_MIN_ORDER_USD = 10
/** A deposit being watched: read every 15 s for 30 minutes; a step up of at least 0.5% is money in. */
const ARRIVAL = { everyMs: 15_000, watchMs: 30 * 60_000, minShare: 0.005 } as const
/** Bybit and OKX Practice offer "Get practice money" while less than this is free. */
const PRACTICE_TOP_UP_BELOW_USD = 1_000
/** "Max" leaves a little for fees and a moving price. */
const MAX_SHARE = 0.98
/** How often Home's "today" re-reads the day's history. */
const LENS_TODAY_MS = 5 * 60_000
/** Coinbase's cash: what a buy spends. */
const COINBASE_CASH = new Set(['USD', 'USDC'])

/** The least of a wallet's fee coin that covers a send or two (TON's own fees; gas on Base and other L2s). */
const WALLET_FEE_COIN: Record<'TON' | 'ETH', number> = { TON: 0.05, ETH: 0.00005 }

/** How often the lens re-reads whether Telegram is linked. */
const TELEGRAM_LINK_MS = 60_000

/** The lens's "Send it to Telegram" on an app's Receive card: `tgaddr|<connection>`. */
const encodeAddressToTelegram = (connectionId: string) => `tgaddr|${connectionId}`
function decodeAddressToTelegram(id: string): string | null {
  const [kind, connectionId, ...rest] = id.split('|')
  return kind === 'tgaddr' && connectionId && rest.length === 0 ? connectionId : null
}

/** The lens's "Send the claim link to Telegram" on a Claim card: `tgclaim|<connection>`. */
const encodeClaimToTelegram = (connectionId: string) => `tgclaim|${connectionId}`
function decodeClaimToTelegram(id: string): string | null {
  const [kind, connectionId, ...rest] = id.split('|')
  return kind === 'tgclaim' && connectionId && rest.length === 0 ? connectionId : null
}

/** A resting order's own card on the lens (its Cancel), opened from its Activity record. */
const orderCardId = (connectionId: string, orderId: string) => `order:${connectionId}:${orderId}`

/** One swap at the preset sizes up to `cap`, the smallest first, the rest as swipe variants. */
function sizedOffer(
  sizes: number[],
  cap: number,
  make: (amountUsd: number) => CardAction,
): CardAction | null {
  const [first, ...rest] = sizes.filter((usd) => usd <= cap).map(make)
  return first ? { ...first, variants: rest.slice(0, 3) } : null
}

/** At most this many points on the lens's day arc. */
const DAY_POINTS = 48

/** The day's P/L as the lens's arc wants it: known points only, thinned to DAY_POINTS, with its span. */
function dayArc(d: DayFigures): { day?: { points: number[]; from: number; to: number } } {
  const known = d.pnl
    .map((v, i) => ({ v, t: d.times[i] }))
    .filter((p): p is { v: number; t: number } => typeof p.v === 'number' && typeof p.t === 'number')
  if (known.length < 2) return {}
  const step = Math.max(1, Math.ceil(known.length / DAY_POINTS))
  const thin = known.filter((_, i) => i % step === 0 || i === known.length - 1).slice(-DAY_POINTS)
  return {
    day: {
      points: thin.map((p) => Math.round(p.v * 100) / 100),
      from: thin[0]?.t ?? 0,
      to: thin[thin.length - 1]?.t ?? 0,
    },
  }
}

/** How long an answer about the day waits for history before answering without its change. */
const DAY_WAIT_MS = 3000

/** A winner this close to its entry has nothing to lock yet. */
const BULK_MIN_ENTRY_PCT = 0.1

import type { HelpTopic } from '../voice/intent'
import { speechAvailable } from '../voice/stt'
import {
  type AnswerTopic,
  buildWorld,
  resolveIntent,
  type VoiceOutcome,
  type VoiceTicket,
  type VoiceWorld,
} from '../voice/world'
import { type ContactRow, listContacts } from '../wallets/contacts'
import { runWalletEarn, walletEarn } from '../wallets/earn'
import { caip, chainByKey, walletChains } from '../wallets/evm/chains'
import { usdPrice } from '../wallets/prices'
import {
  decodeSendAction,
  runSend,
  type SendOutcome,
  sendActionId,
  sendRoute,
  sendWords,
  walletSessionReady,
} from '../wallets/send'
import {
  quoteWalletSwap,
  runWalletSwap,
  TON_NETWORK,
  type WalletSwapOrder,
  walletQuoteCoin,
  walletSpotPrice,
  walletSwapNetworks,
  walletSwapsOff,
} from '../wallets/swap'
import { parseTonAddress } from '../wallets/ton/chain'
import { friendlyTon } from '../wallets/ton/connect'
import { quoteFor } from '../watchlist/quotes'
import { addPriceAlert, addWatchItem, listWatchlist, markPriceAlertFired } from '../watchlist/repo'
import { withProtection } from './protection'
import { plainReason } from './reason'
import { type DayFigures, dayLines, readDay } from './today'

/** A viewer with no glasses: the public demo's deck as its glasses would show it. */
const PREVIEW: GlassesSink = {
  deckUser: () => ({ firstName: 'there', email: '', linkedSince: new Date() }),
  pushDeck: () => {},
  pushInterrupt: () => {},
  pushPrefs: () => {},
  withdraw: () => {},
  pushShortcuts: () => {},
}

/** A spoken ticket's action id: the ticket itself stays on the server. */
const VOICE_PREFIX = 'voice|'

/** A shortcut proposal's action ids: run it, skip it (sent when the wearer dismisses), and a test's. */
const SHORTCUT_PREFIX = 'sc|'
/** A proposal's action names its plan version: "sc|<id>|v2". */
const shortcutActionId = (id: string, version: number) => `${SHORTCUT_PREFIX}${id}|v${version}`
export const SHORTCUT_SKIP_PREFIX = 'sc-skip|'
const SHORTCUT_TEST = 'sc-test'
/** A fill lands a moment before the position it changed: wait for it before proposing on it. */
const FILL_SETTLE_MS = 2_000

/** A shortcut's proposal waiting for a yes (on the lens or in Telegram). Used once; the timer expires it. */
interface HeldProposal {
  fire: ShortcutFire
  proposal: Proposal
  words: FireWords
  cardId: string
  expiresAt: number
  timer: ReturnType<typeof setTimeout> | undefined
  telegram: MessageRef | null
  /** Also retained when a throttled send finishes after the proposal changed or ended. */
  telegramOutcome?: string
  telegramEditing?: Promise<void>
  /** Its one Activity event: proposed, then how it ended, updated in place. */
  activityId: string | null
  /** The plan's version: a changed plan gets the next one, and only a tap on it approves. */
  version: number
}

/** How long a (re)connecting pair of glasses waits for the first venue data. */
const FIRST_DATA_WAIT_MS = 2_500
/** Sōba's own recent orders, so their fills aren't logged twice (the receipt already is). */
const OWN_ORDERS_KEPT = 200
/** Fills kept in memory, so a Result can read its own order's fill (price, closed P/L, fee). */
const RECENT_FILLS_KEPT = 300
/** Stops and targets seen in open orders, remembered so the fill they cause can be named. */
/** Candles fetched past a move rule's window, so its start is always covered. */
const WARM_EXTRA_MIN = 2
const TRIGGERS_KEPT = 500
/** How often a Result looks for its order's fill while it waits. */
const FILL_POLL_MS = 100
/** How long a fill waits for Sōba's own in-flight order to return before it's attributed. */
const IN_FLIGHT_WAIT_MS = 5_000
/** After a closing fill, how long the position read gets to catch up before a call's result is judged. */
const CALL_RESULT_WAIT_MS = 6_000
/** A prediction fill this close to one of Sōba's own trades (same outcome, same side) is that trade. */
const OWN_TRADE_MATCH_MS = 5 * 60_000
/** Nansen may deliver a transfer more than once; the same one within a day is shown once. */
const WALLET_MOVE_DEDUPE_MS = 24 * 60 * 60_000
/** Watched markets' 24-hour change and open state are re-read this often while live. */
const MARKET_INFO_MS = 5 * 60_000
/** The lens's Trending bets card reads Polymarket's list this often at most. */
const TRENDING_LENS_MS = 5 * 60_000
/** The lens and voice read Earn positions this often at most. */
const LENS_EARN_MS = 5 * 60_000

/**
 * A fill from outside Sōba as the lens says it (round 3): what it did to the
 * position, then its dollars and, for a reduce or close, its P/L after fees.
 * A venue that doesn't say what it did gets "1 ETH order filled outside Soba".
 */
export function fillWords(fill: Fill): [string, string] {
  const verb = fill.side === 'buy' ? 'Bought' : 'Sold'
  const value = fill.valueUsd !== null ? ` ${GLYPH.dot} ${formatUsd(fill.valueUsd)}` : ''
  // The size exactly as filled ("105.5", "0.000001"), never a display rounding.
  const qty = exactQty(fill.size)
  if (fill.outcome)
    return [
      '1 bet order filled outside Soba',
      fitFirst([
        `${verb} ${qty} ${fill.outcome} at ${formatCents(fill.price)}${value}`,
        `${verb} ${qty} ${fill.outcome}${value}`,
      ]),
    ]
  const coin = fill.market
  const side = fill.positionSide
  // Shorter wordings drop the price, the verb, then the coin (line 1 names it); the dollars and
  // the P/L stay.
  const priced = fitFirst([
    `${verb} ${qty} ${coin} at $${formatMarketPrice(fill.price)}${value}`,
    `${verb} ${qty} ${coin}${value}`,
    `${qty} ${coin}${value}`,
    `${qty}${value}`,
  ])
  const pnl =
    fill.closedPnlUsd !== undefined
      ? ` ${GLYPH.dot} P/L ${signedUsd(fill.closedPnlUsd - (fill.feeUsd ?? 0))}`
      : ''
  const taken = fitFirst([
    `${verb} ${qty} ${coin}${value}${pnl}`,
    `${qty} ${coin}${value}${pnl}`,
    `${qty}${value}${pnl}`,
    `${qty} ${coin}${pnl}`,
  ])
  const said = (long: string, short: string) => fitFirst([long, short])
  switch (fill.effect) {
    case 'opened':
      return [said(`${coin} ${side} opened outside Soba`, `${coin} ${side} opened`), priced]
    case 'added':
      return [said(`Added to ${coin} ${side} outside Soba`, `Added to ${coin} ${side}`), priced]
    case 'reduced':
      return [said(`${coin} ${side} reduced outside Soba`, `${coin} ${side} reduced`), taken]
    case 'closed':
      return [said(`${coin} ${side} closed outside Soba`, `${coin} ${side} closed`), taken]
    case 'flipped':
      return [
        said(
          `${coin} flipped ${side} to ${side === 'long' ? 'short' : 'long'} outside Soba`,
          `${coin} flipped to ${side === 'long' ? 'short' : 'long'}`,
        ),
        priced,
      ]
    default:
      return [said(`1 ${coin} order filled outside Soba`, `1 ${coin} order filled`), priced]
  }
}

/**
 * A fill is a stop or target that fired only when the order was a protective
 * (reduce-only) stop or target and the venue says the fill closed something:
 * an opening stop order that fills opens a position, it closes nothing.
 */
export function firedTrigger(fill: Fill, order: VenueOrder): boolean {
  if (fill.connectionId !== order.connectionId || fill.orderId !== order.orderId || fill.side !== order.side)
    return false
  if (fill.instrument ? fill.instrument !== order.instrument : fill.market !== order.symbol) return false
  if (fill.positionSide && fill.side !== (fill.positionSide === 'long' ? 'sell' : 'buy')) return false
  const protective = (order.kind === 'stop' || order.kind === 'target') && order.reduceOnly
  // Some exchanges omit the position effect. The exact reduce-only order and market prove it.
  const closing =
    fill.effect === 'reduced' ||
    fill.effect === 'closed' ||
    fill.effect === 'flipped' ||
    (fill.effect === undefined && fill.instrument !== undefined)
  return protective && closing
}

/**
 * What a close made or lost. "After fees" only when the venue's own fills
 * cover the whole filled size and each carries its closed P/L and fee; any
 * gap (a fill not reported yet) keeps the estimate: the fill price against
 * the entry, before fees.
 */
export function closedMoney(
  fills: Fill[],
  filled: number,
  price: number,
  before: Pick<Position, 'entryPrice' | 'side'>,
): { pnl: number; afterFees: boolean } {
  const covered = fills.reduce((sum, f) => sum + f.size, 0)
  const complete =
    fills.length > 0 &&
    (covered > filled || sameQty(covered, filled)) &&
    fills.every((f) => f.closedPnlUsd !== undefined && f.feeUsd !== undefined)
  if (complete)
    return {
      pnl: fills.reduce((sum, f) => sum + (f.closedPnlUsd ?? 0) - (f.feeUsd ?? 0), 0),
      afterFees: true,
    }
  return { pnl: (price - before.entryPrice) * filled * (before.side === 'long' ? 1 : -1), afterFees: false }
}

/** A proposal's second line: "Suggests: close 25% · ~$316", or its label when it has no dollars. */
function suggests(proposal: Proposal): string {
  const lowered = `${proposal.label.charAt(0).toLowerCase()}${proposal.label.slice(1)}`
  const withMoney = proposal.money ? `Suggests: ${proposal.op} ${GLYPH.dot} ${proposal.money}` : ''
  if (withMoney && lensSafe(withMoney).length <= 40) return withMoney
  const plain = `Suggests: ${lowered}`
  return lensSafe(plain).length <= 40 ? plain : `Suggests: ${proposal.op}`
}

/** A pair of open glasses for this user. */
export interface GlassesSink {
  deckUser(): DeckUser | null
  pushDeck(cards: Card[]): void
  /** Show a card over whatever is on the lens now (an alert, a send's result). */
  pushInterrupt(card: Card): void
  /** Alert settings or mute changed (the phone page shows them). */
  pushPrefs(prefs: GlassesPrefs): void
  /** A shortcut's proposal ended away from the lens: it expired, or was answered in Telegram. */
  withdraw(cardId: string, reason: 'expired' | 'handled'): void
  /** The shortcuts changed (the phone page lists them). */
  pushShortcuts(items: ShortcutSummary[]): void
  /** The account is gone (a sandbox guest deleted): close the socket. */
  close?(): void
}

/** What the phone page shows: mute, alert rules, voice's microphone, and whether voice works here. */
export interface GlassesPrefs {
  mutedUntil: number | null
  alerts: AlertSettings
  mic: MicSource
  voice: boolean
  /** Gesture hints on the lens (Lens 2.0). */
  tips: Tips
  /** Telegram is linked (where alerts go while the glasses are off), for the phone page. */
  telegram: boolean
}

interface Health {
  regionBlocked?: boolean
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
  /** Glasses connected but not worn (off the face, or in the case): see `looking`. */
  private readonly resting = new Set<GlassesSink>()
  private running = false
  private lingerTimer: ReturnType<typeof setTimeout> | null = null
  private mode: Mode = 'live'
  /** The apps in the viewed mode. */
  private connections: ConnectionRow[] = []
  /** How many apps sit in the other mode (for the "switch" hint). */
  private otherModeApps = 0
  private readonly watches = new Map<string, { watch: VenueWatch | null; conn: ConnectionRow }>()
  private readonly snapshots = new Map<string, AccountSnapshot>()
  /** Spot prices for the lens's swap read-backs, by "<connection>:<coin>". */
  private readonly spotQuotes = new Map<string, { price: number; at: number }>()
  private readonly spotCharts = new Map<string, { points: SpotPoint[]; at: number }>()
  private readonly spotQuoting = new Set<string>()
  private readonly health = new Map<string, Health>()
  private readonly recordedBucket = new Map<string, number>()
  private readonly ownOrders: string[] = []
  /** The latest fills from every stream, Sōba's own included (a Result reads its P/L from them). */
  private readonly recentFills: Fill[] = []
  /** Sōba's own orders being sent, per account: a fill that arrives meanwhile waits for their ids. */
  private readonly inFlight = new Map<string, Set<Promise<unknown>>>()
  /** Every money send goes through here (`money/`): one row from the start, Unknown when no answer. */
  private readonly money: MoneyDesk
  /** Every stop and target seen in open orders, by order id: when one fills, it says so. */
  private readonly triggers = new Map<string, VenueOrder>()
  private readonly protectionChangedAt = new Map<string, number>()
  /** Sōba's recent prediction trades: Polymarket's trade feed carries no order id to match. */
  private readonly ownPredictionTrades: {
    connectionId: string
    tokenId: string
    side: 'buy' | 'sell'
    at: number
  }[] = []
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
  private muteTimer: ReturnType<typeof setTimeout> | null = null
  /**
   * Shortcuts: the user's rules (they replace the old position,
   * move and odds alerts), what they remember between checks, and proposals
   * waiting for a yes on the lens or in Telegram.
   */
  private shortcuts: Shortcut[] = []
  private readonly shortcutMemory = newShortcutMemory()
  /** Coins (per network and window) whose recent prices came from candles: see `warmMoves`. */
  private readonly warmed = new Set<string>()
  private readonly proposals = new Map<string, HeldProposal>()
  private shortcutTimer: ReturnType<typeof setInterval> | null = null
  /** This network's perps (funding, and prices of coins not held on Testnet), while a rule needs them. */
  private perps = new Map<string, PerpMarket>()
  /** Background holds (the shortcut watcher): data keeps flowing, but nobody counts as looking. */
  private holds = 0
  /** What the user watches without holding it, and the live price feeds behind it. */
  private watchlist: WatchItem[] = []
  private marketInfos = new Map<string, MarketInfo>()
  /** Each watched market's event and market (both outcomes, buy prices), for its Bet Yes / Bet No. */
  private betMarkets = new Map<string, { event: BetEvent; market: BetMarket }>()
  /** Polymarket's trending events for the lens card, read at most every few minutes. */
  private trending: { at: number; events: BetEvent[] } | null = null
  private trendingReading = false
  /** Each app's Earn products and positions, read at most once a minute. */
  private earnCache = new Map<string, { at: number; products: Promise<EarnProduct[]> }>()
  /** The last Earn read the lens and voice show (a read older than a few minutes starts a new one). */
  private earnView = { products: [] as EarnProduct[], at: 0, reading: false }
  private watchFeeds: (() => void)[] = []
  private marketInfoTimer: ReturnType<typeof setInterval> | null = null
  private watchKey = ''
  /** Telegram calls waiting on the glasses (newest first). */
  private calls: CallRow[] = []
  /** Checked tickets waiting for their confirm (a tap on a spoken read-back, a website confirm); each is used once. */
  private readonly tickets = new TicketBook<VoiceTicket>()

  /** The public demo: real data, no actions, ever. */
  private readonly readOnly: boolean

  constructor(private readonly userId: string) {
    this.readOnly = isDemoUser(userId)
    this.money = new MoneyDesk({
      userId,
      log: (row) => this.log({ userId, ...row }),
      lenses: () => this.looking(),
      keepRunning: () => this.hold(),
      refreshed: (connectionId) => {
        void this.watches.get(connectionId)?.watch?.refresh()
        this.pushDeckNow()
      },
    })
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
    this.reprioritise()
    let released = false
    return () => {
      if (released) return
      released = true
      this.viewers -= 1
      this.reprioritise()
      this.maybeSleep()
    }
  }

  /**
   * The shortcut watcher: keeps the rules running with nothing open (glasses
   * off, no tab), at background priority, until the returned release is called.
   */
  hold(): () => void {
    this.holds += 1
    this.wake()
    let released = false
    return () => {
      if (released) return
      released = true
      this.holds -= 1
      this.maybeSleep()
    }
  }

  /**
   * Glasses on someone's face. A pair taken off (or put in its case) stays
   * connected but counts as not there: the apps aren't read for it, frames
   * aren't pushed to it, and proposals go to Telegram as with no glasses.
   */
  private looking(): GlassesSink[] {
    return [...this.sinks].filter((s) => !this.resting.has(s))
  }

  /** The wearer took the glasses off, or put them back on (the Even app's wearing sensor). */
  setWorn(sink: GlassesSink, worn: boolean): void {
    if (!this.sinks.has(sink)) return
    if (worn === !this.resting.has(sink)) return
    if (worn) {
      this.resting.delete(sink)
      this.wake()
      this.reprioritise()
      // Back on: what it shows now, and proposals still waiting for their yes.
      void this.syncing.then(() => {
        if (!this.sinks.has(sink) || this.resting.has(sink)) return
        sink.pushDeck(this.deckFor(sink))
        const now = Date.now()
        for (const [id, held] of this.proposals)
          if (held.expiresAt > now)
            sink.pushInterrupt(this.proposalCard(id, held.words, held.proposal, held.expiresAt, held.version))
      })
    } else {
      this.resting.add(sink)
      this.reprioritise()
      this.maybeSleep()
    }
  }

  /** Who is looking now: glasses first, then a website tab, else nobody (lingering, or the watcher's hold). */
  private priority(): WatchPriority {
    return this.looking().length > 0 ? 'glasses' : this.viewers > 0 ? 'viewer' : 'background'
  }

  private reprioritise(): void {
    const priority = this.priority()
    for (const { watch } of this.watches.values()) watch?.prioritise?.(priority)
  }

  async attach(sink: GlassesSink): Promise<void> {
    this.sinks.add(sink)
    this.wake()
    this.reprioritise()
    await this.syncing
    // Don't push a deck without positions: the glasses would lose their place
    // (and a tap could land on the wrong card). Wait briefly for first data.
    await this.settle(FIRST_DATA_WAIT_MS)
    sink.pushDeck(this.deckFor(sink))
    sink.pushShortcuts(this.shortcutSummaries())
    // Proposals still waiting for their yes, with their original deadlines: a lens that
    // (re)connects can open them from Activity, and they take their turn as frames.
    const now = Date.now()
    for (const [id, held] of this.proposals)
      if (held.expiresAt > now)
        sink.pushInterrupt(this.proposalCard(id, held.words, held.proposal, held.expiresAt, held.version))
  }

  detach(sink: GlassesSink): void {
    this.sinks.delete(sink)
    this.resting.delete(sink)
    this.reprioritise()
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
    if (this.looking().length + this.viewers + this.holds > 0 || !this.running || this.lingerTimer) return
    this.lingerTimer = setTimeout(() => {
      this.lingerTimer = null
      if (this.looking().length + this.viewers + this.holds === 0) this.stopAll()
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

  /**
   * Which coins each app that opens trades lists as a perp, in the world being
   * viewed (Markets' app logos, the ticket's app picker). `null` means every
   * coin Markets shows (Hyperliquid's own list) or not known yet.
   */
  async readListings(): Promise<{ connectionId: string; venue: VenueId; coins: string[] | null }[]> {
    const release = this.retain()
    try {
      await this.syncing
      await this.settle(LIVE.firstReadWaitMs)
      return [...this.watches.values()]
        .filter(({ conn }) => PROVIDER[conn.venue].actions.includes('open'))
        .map(({ conn, watch }) => ({
          connectionId: conn.id,
          venue: conn.venue,
          coins: watch?.listed?.() ?? null,
        }))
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
          ...(isServerWallet(conn) ? { name: walletName(conn), custody: 'server' as const } : {}),
          health: state,
          lastError: state === 'error' ? (this.health.get(conn.id)?.lastError ?? conn.lastError) : null,
          valueUsd: s?.accountValueUsd ?? null,
          freeUsd: s?.freeUsd ?? null,
          ...this.moneyOf(conn.id),
          pnlUsd: openPnl(s),
          login: this.login(conn.id),
          can: ACTIONS.filter((action) => this.can(conn.id, action, 'web').allowed),
          positions,
          predictions,
          holdings: s?.holdings ?? [],
          orders: s?.orders ?? [],
          ...(watch?.swap
            ? { spot: { quote: watch.quoteCoin ?? 'USDC', coins: offeredCoins(watch, s) } }
            : VENUES[conn.venue].kind === 'wallet'
              ? walletSpotInfo(conn)
              : {}),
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

  /**
   * The demo deck with every action a trading account would offer, for the
   * website's try-it lens: tap through actions and their read-back. Nothing
   * can be sent from it (the lens fakes the receipt, and the demo engine
   * refuses every action anyway).
   */
  rehearsalDeck(): Card[] {
    return this.deckFor(PREVIEW, { rehearse: true })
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

  /**
   * The sandbox's "what if the price moves?": every paper account moves that
   * coin's price, and the engine re-checks at once. False when there's none
   * running (the engine is asleep or this isn't a sandbox guest).
   */
  nudgePaper(symbol: string, offset: number): boolean {
    let moved = false
    for (const { watch } of this.watches.values()) {
      if (!watch?.nudge) continue
      watch.nudge(symbol, offset)
      moved = true
    }
    return moved
  }

  /** The user is gone (a sandbox guest deleted): stop everything now, sockets included. */
  dispose(): void {
    for (const w of this.arrivals.values()) clearInterval(w.timer)
    this.arrivals.clear()
    if (this.lingerTimer) clearTimeout(this.lingerTimer)
    this.lingerTimer = null
    for (const sink of [...this.sinks]) sink.close?.()
    this.sinks.clear()
    this.resting.clear()
    this.viewers = 0
    this.holds = 0
    if (this.running) this.stopAll()
  }

  /** Call after the user switched Live / Practice. */
  async modeChanged(): Promise<void> {
    this.resetEarn()
    if (!this.running) return
    await this.syncConnections()
    this.pushDeckNow()
    this.pushPortfolioNow()
  }

  // ── Glasses ────────────────────────────────────────────────────────────

  deckFor(sink: GlassesSink, opts: { rehearse?: boolean } = {}): Card[] {
    const user = sink.deckUser()
    if (!user) return []
    // Watched bets' cards (Bet Yes / Bet No where Polymarket can bet); watched coins open New trade.
    const quotes = this.watchQuotes()
    const watch = betWatchCards(this.watchlist, quotes, Date.now(), (item) => {
      const found = this.betMarkets.get(item.tokenId)
      return found ? this.betActions(found.event, found.market) : []
    }).map((card) => (card.actions.length ? { ...card, mode: this.mode } : card))
    const trending = this.trendingCard()
    if (trending) watch.push(trending)
    if (this.connections.length === 0) {
      const [first, ...rest] = buildDeck(user, 0)
      // The viewed network on every session card, so empty Home still says TEST or LIVE.
      const session =
        this.otherModeApps > 0
          ? otherModeCard(user, this.mode, this.otherModeApps)
          : first && { ...first, mode: this.mode }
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
    const presets = this.prefs.settings.presets
    // Nansen market cards: the first few coins held, each once, right after its position.
    const contextCoins = [...new Set(positions.map((p) => p.symbol))].slice(0, NANSEN.contextCoins)
    warmContext(contextCoins, () => this.scheduleDeckPush())
    // Charts for Detail (Lens 2.0): the most urgent positions' and bets' recent prices.
    warmPositionCharts(positions, () => this.scheduleDeckPush())
    warmBetCharts(predictions, () => this.scheduleDeckPush())
    const shownContext = new Set<string>()
    const positionCards = positions.flatMap((p) => {
      const account = this.accountName(p.connectionId)
      const tag = this.accountTag(p.connectionId)
      const base = positionCard(p, presets, account, tag)
      const card: Card = { ...base, chart: positionChart(p), app: p.connectionId }
      if (shownContext.has(p.symbol) || !contextCoins.includes(p.symbol)) return [card]
      const context = cachedContext(p.symbol)
      const market = context ? contextCard(context, p.mode) : null
      if (!market) return [card]
      shownContext.add(p.symbol)
      // The coin's 24 hours, and Long or Short on it (priced from the position's own network).
      return [card, { ...market, actions: this.openActions(p.symbol, p.markPrice, p.connectionId) }]
    })
    const predictionCards = predictions.map((p): Card => {
      const blocked = this.can(p.connectionId, 'bet', 'lens')
      const card = predictionCard(
        p,
        undefined,
        presets,
        this.accountName(p.connectionId),
        blocked.allowed ? undefined : blocked.condition.copy,
      )
      // A bet's chart only fits under a one-line question; a longer one keeps its words (final spec, "Detail").
      return { ...(betChartFits(p) ? { ...card, chart: predictionChart(p) } : card), app: p.connectionId }
    })
    const homes = this.appHomes(positionCards, predictionCards, watch)
    const session = liveSessionCard({
      firstName: user.firstName,
      snapshots,
      connectedApps: new Set(this.connections.map((c) => c.venue)).size,
      mode: this.mode,
    })
    const today = this.todayUsd()
    const logins = this.expiryCards()
    const proposals = [...this.proposals.entries()]
      .filter(([, held]) => held.expiresAt > Date.now())
      .map(([id, held]) => this.proposalCard(id, held.words, held.proposal, held.expiresAt, held.version))
    const needs = needsCard({
      mode: this.mode,
      risky: positionCards
        .filter((c) => c.kind === 'position' && c.row?.nearLiq)
        .map((c) => ({
          card: c.id,
          text: c.row?.text ?? c.title,
          app: c.app ? this.accountName(c.app) : '',
        })),
      logins: logins.map((c) => ({ card: c.id, text: c.body[0]?.text ?? c.title })),
      unprotected: homes.protects,
      claims: homes.claims,
      calls: this.callCards().map((c) => ({ card: c.id, text: c.title })),
      proposals: proposals.map((c) => ({
        card: c.id,
        text: `Shortcut ${GLYPH.dot} ${c.actions[0]?.label ?? c.title}`.slice(0, 40),
      })),
    })
    return [
      {
        ...(this.readOnly
          ? { ...session, title: `${session.title} demo` }
          : this.withMute(session, user.timeZone)),
        ...(today === null ? {} : { todayUsd: today }),
        ...(this.today.mode === this.mode && this.today.day ? { day: this.today.day } : {}),
      },
      ...(needs ? [needs] : []),
      ...homes.apps,
      ...this.callCards(),
      ...logins,
      ...positionCards,
      ...predictionCards,
      ...homes.extra,
      // Waiting proposals, so Needs you can open one missed on the lens (or asked in Telegram first).
      ...proposals,
      ...[this.earnLensCard()].filter((card): card is Card => card !== null),
      watchlistCard({
        items: this.watchlist,
        quotes,
        picks: (symbol) =>
          homes.extra.filter((c) => c.id.startsWith('pick:') && c.id.endsWith(`:${symbol}`)).map((c) => c.id),
        more: [...(trending ? [trending] : []), ...positionCards.filter((c) => c.kind === 'market')],
        mode: this.mode,
      }),
      ...watch,
      ...(this.readOnly ? [] : [deviceCard(user)]),
    ].map((card) => (opts.rehearse ? card : this.withAvailability(card)))
  }

  /** The busiest coins per network, read now and then, for an app's "New trade" list. */
  private readonly busiest = new Map<Mode, { coins: PerpMarket[]; at: number }>()

  private busiestCoins(mode: Mode): PerpMarket[] {
    const held = this.busiest.get(mode)
    if (!held || Date.now() - held.at > LENS_TOP_COINS_MS) {
      this.busiest.set(mode, { coins: held?.coins ?? [], at: Date.now() })
      void perpList(mode)
        .then((list) => {
          // The whole list, busiest first: New trade shows the top few and prices every coin from it.
          this.busiest.set(mode, { coins: list, at: Date.now() })
          this.scheduleDeckPush()
        })
        .catch(() => {})
    }
    return held?.coins ?? []
  }

  /**
   * Each connected app's home on the lens (`cards/apps.ts`), and the cards it
   * opens: the coins to start a trade on, its orders, its swaps, the read-back
   * that protects its positions without a stop. Apps in the venues' own order.
   */
  private appHomes(
    positionCards: Card[],
    predictionCards: Card[],
    watch: Card[],
  ): {
    apps: Card[]
    extra: Card[]
    protects: { app: string; count: number; card: string; action: string }[]
    claims: { app: string; usd: number }[]
  } {
    const apps: Card[] = []
    const extra: Card[] = []
    const protects: { app: string; count: number; card: string; action: string }[] = []
    const claims: { app: string; usd: number; card?: string }[] = []
    const ordered = [...this.connections].sort(
      (a, b) => VENUE_ORDER.indexOf(a.venue) - VENUE_ORDER.indexOf(b.venue),
    )
    const watchedCoins = this.watchlist.flatMap((i) => (i.kind === 'coin' ? [i.symbol.toUpperCase()] : []))
    const betPicks = watch.filter((c) => c.id.startsWith('watch:m:') && c.actions.length > 0).map((c) => c.id)
    ordered.forEach((conn, rank) => {
      const s = this.snapshots.get(conn.id)
      const name = this.accountName(conn.id).replace(` ${GLYPH.dot} `, ' ')
      const kind = VENUES[conn.venue].kind
      const action: Action =
        kind === 'wallet'
          ? 'send'
          : conn.venue === 'polymarket'
            ? 'bet'
            : conn.venue === 'coinbase'
              ? 'swap'
              : 'open'
      const decision = this.can(conn.id, action)
      const blocked = this.readOnly || decision.allowed ? null : decision.condition
      const holdings = [
        ...positionCards.filter((c) => c.kind === 'position' && c.app === conn.id),
        ...predictionCards.filter((c) => c.app === conn.id),
      ]
      // Its orders: one card of cancels, opened from "Orders (n)".
      const orders = s?.orders ?? []
      if (orders.length)
        extra.push({
          id: `orders:${conn.id}`,
          kind: 'account',
          title: `${name} orders`,
          mode: conn.mode,
          app: conn.id,
          body: [{ text: `${orders.length} order${orders.length === 1 ? '' : 's'} waiting`, tone: 'bright' }],
          actions: orders.slice(0, 8).map((o) => ({
            id: encodeCancel(conn.id, o.orderId),
            ...cancelWords(o, this.accountName(conn.id)),
            verb: 'cancel order',
          })),
        })
      // Each order on its own too, for its Activity record's "View order".
      for (const o of orders.slice(0, 8))
        extra.push({
          id: orderCardId(conn.id, o.orderId),
          kind: 'account',
          title: `${name} order`,
          mode: conn.mode,
          app: conn.id,
          body: [{ text: cancelWords(o).label.replace(/^Cancel /, ''), tone: 'bright' }],
          actions: [
            {
              id: encodeCancel(conn.id, o.orderId),
              ...cancelWords(o, this.accountName(conn.id)),
              verb: 'cancel order',
            },
          ],
        })
      // Swaps and moves (Hyperliquid spot, Coinbase), and a wallet's sends.
      let swap: string | undefined
      let money: { copy: string; short: string; go: EntryGo } | undefined
      let fund: { card: Card; topUp?: string; funding?: string } | null = null
      // A wallet sends and swaps from its own card, once its balances are in.
      let main: AppMain = { kind: 'wallet', card: null }
      let receiveId: string | undefined
      if (kind === 'wallet' && s) {
        const card = walletCard(s, {
          sends: this.walletSends(conn.id),
          swaps: this.walletLensSwaps(s),
          pending: this.pendingSends.get(conn.id) ?? null,
        })
        // Its mark rides along for the swap read-back's picture.
        extra.push({ ...card, title: name, app: conn.id, venue: conn.venue })
        main = { kind: 'wallet', card: card.id }
        const receive = this.receiveCard(conn, name)
        extra.push(receive)
        receiveId = receive.id
        const short = this.moneyRow(conn, undefined, [], null)
        if (short) money = { ...short, go: { to: 'card', id: receive.id } }
      }
      const spot = kind !== 'wallet' && s ? this.spotActions(s) : []
      if (kind !== 'wallet') {
        if (spot.length && s) {
          const card = accountCard(s, { actions: spot })
          if (card) {
            extra.push({ ...card, title: name, app: conn.id })
            swap = card.id
          }
        }
        fund = this.fundCard(conn, name)
        if (fund) extra.push(fund.card)
        if (conn.venue === 'polymarket') {
          // New bet from this app bets from this account: the shared picks only when it is the one they use.
          const betFrom = this.betConnection()
          main = {
            kind: 'bet',
            picks: !betFrom || betFrom.id === conn.id ? betPicks : this.betPicksFor(conn.id, extra),
          }
          money = this.moneyRow(conn, swap, spot, fund)
        } else if (conn.venue === 'coinbase') {
          main = { kind: 'spot', card: swap ?? null }
          // No cash to buy with: the row says so, and how to add some.
          money = this.moneyRow(conn, swap, spot, fund)
        } else {
          main = { kind: 'trade', picks: this.pickCards(conn, watchedCoins, extra) }
          // Binance Demo starts with everything on Spot: the row says where, and the fix.
          money = this.moneyRow(conn, swap, spot, fund)
        }
      }
      // Protect: a stop at the preset on each of its positions without one (only where it can trade).
      let protect: { count: number; card: string; action: string } | undefined
      const bare = (s?.positions ?? []).filter((p) => p.stopPrice === null).length
      if (bare > 0 && !blocked && this.can(conn.id, 'manage').allowed) {
        const { card, open } = this.bulkCard('protect', conn.id)
        if (open) {
          extra.push({ ...card, app: conn.id })
          protect = { count: bare, card: card.id, action: open }
          protects.push({ app: name, ...protect })
        }
      }
      const claimUsd = (s?.predictions ?? [])
        .filter((p) => p.redeemable)
        .reduce((sum, p) => sum + (p.valueUsd ?? 0), 0)
      let claimCard: string | undefined
      if (claimUsd > 0) {
        const card = this.claimCard(conn, name, claimUsd)
        extra.push(card)
        claimCard = card.id
        claims.push({ app: name, usd: claimUsd, card: card.id })
      }
      apps.push(
        appCard({
          conn,
          name,
          valueUsd: s?.accountValueUsd ?? null,
          freeUsd: kind === 'wallet' ? null : s?.freeUsd,
          pnlUsd: s ? openPnl(s) : null,
          asOf: s?.asOf,
          blocked,
          main,
          holdings,
          coins:
            kind === 'wallet' || conn.venue === 'coinbase'
              ? this.coinRows(conn, name, s, main.kind === 'wallet' ? (main.card ?? undefined) : swap, extra)
              : undefined,
          protect,
          claimUsd,
          swap,
          money,
          receive: receiveId,
          claim: claimCard,
          moreHoldings: Math.max(
            0,
            (s?.positions.length ?? 0) + (s?.predictions?.length ?? 0) - holdings.length,
          ),
          // Practice money on hand while there's little left to practise with.
          ...(fund?.topUp && (s?.freeUsd ?? 0) < PRACTICE_TOP_UP_BELOW_USD
            ? { topUp: { card: fund.card.id, action: fund.topUp } }
            : {}),
          orders: orders.length ? { card: `orders:${conn.id}`, count: orders.length } : undefined,
          rank,
        }),
      )
    })
    return { apps, extra, protects, claims }
  }

  /**
   * A wallet's Receive card: its own address (two lines, so all of it shows),
   * the network to send on, and Send it to Telegram when Telegram is linked
   * (the card with its QR, and the arrival watch).
   */
  private receiveCard(conn: ConnectionRow, name: string): Card {
    const address = (conn.meta as { address?: string } | null)?.address ?? conn.accountRef
    const ton = conn.venue === 'gram'
    const chain =
      conn.mode === 'test' ? (ton ? 'TON testnet' : testReceiveNetwork(conn)) : ton ? 'TON' : 'Base'
    const half = Math.ceil(address.length / 2)
    const linked = this.telegramLinked()
    return {
      id: `receive:${conn.id}`,
      kind: 'account',
      title: `Receive ${GLYPH.dot} ${name}`,
      mode: conn.mode,
      app: conn.id,
      body: [
        { text: address.slice(0, half), tone: 'bright' },
        { text: address.slice(half), tone: 'bright' },
        { text: `Only send on ${chain}`, tone: 'normal' },
        { text: linked ? 'Tap: send it to Telegram' : 'Its QR is on the website', tone: 'dim' },
      ],
      actions: linked
        ? [
            {
              id: encodeAddressToTelegram(conn.id),
              label: 'Send it to Telegram',
              verb: 'send',
              target: name,
              confirm: [
                { text: `Send your ${name} address to Telegram`, tone: 'bright' },
                { text: 'With its QR, to copy or scan', tone: 'normal' },
                { text: 'I’ll say when money arrives', tone: 'normal' },
                { text: chain, tone: 'dim' },
              ],
            },
          ]
        : [],
    }
  }

  /**
   * A Polymarket app's won bets: what they come to, that claiming needs the
   * owner's wallet, and the claim link to Telegram when it's linked (it opens
   * the app's Claim tab on the website).
   */
  private claimCard(conn: ConnectionRow, name: string, usd: number): Card {
    const linked = this.telegramLinked()
    return {
      id: `claims:${conn.id}`,
      kind: 'account',
      title: `Claim ${GLYPH.dot} ${name}`,
      mode: conn.mode,
      app: conn.id,
      body: [
        { text: `${formatUsd(usd)} won on ${name}`, tone: 'bright' },
        { text: 'Claiming needs your own wallet', tone: 'normal' },
        { text: `Website: ${name} ${GLYPH.dot} Claim`, tone: 'normal' },
        {
          text: linked ? 'Tap: send the link to Telegram' : 'Link Telegram to get the link there',
          tone: 'dim',
        },
      ],
      actions: linked
        ? [
            {
              id: encodeClaimToTelegram(conn.id),
              label: 'Send the claim link to Telegram',
              verb: 'send',
              target: name,
              confirm: [
                { text: 'Send the claim link to Telegram', tone: 'bright' },
                { text: `${formatUsd(usd)} won on ${name}`, tone: 'normal' },
                { text: 'It opens Claim, for your wallet', tone: 'normal' },
              ],
            },
          ]
        : [],
    }
  }

  /** The lens's claim handoff: the Claim tab's link, sent to Telegram. */
  private async sendClaimToTelegram(connectionId: string): Promise<Executed> {
    const conn = this.connections.find((c) => c.id === connectionId)
    const name = conn ? this.accountName(conn.id) : 'Polymarket'
    const usd = (this.snapshots.get(connectionId)?.predictions ?? [])
      .filter((p) => p.redeemable)
      .reduce((sum, p) => sum + (p.valueUsd ?? 0), 0)
    if (!conn || usd <= 0)
      return {
        title: 'Claim',
        target: name,
        result: { ok: false, headline: 'Not sent', detail: 'Nothing to claim now' },
      }
    const { sendClaimToTelegram } = await import('../telegram/handoff')
    const sent = await sendClaimToTelegram(this.userId, { app: name, usd: formatUsd(usd), venue: conn.venue })
    return {
      title: 'Claim',
      target: name,
      mode: conn.mode,
      result: sent.ok
        ? { ok: true, headline: 'Sent to Telegram', detail: 'Open it on your phone to claim' }
        : { ok: false, headline: 'Not sent', detail: sent.error },
    }
  }

  /** Whether this account's Telegram is linked, read now and then (the lens offers Send it to Telegram). */
  private telegramLinked(): boolean {
    const t = this.telegram
    if (!t.reading && Date.now() - t.at > TELEGRAM_LINK_MS) {
      t.reading = true
      void linkForUser(this.userId)
        .then((link) => {
          const was = this.telegram.linked
          this.telegram = { linked: Boolean(link), at: Date.now(), reading: false }
          if (was !== this.telegram.linked) {
            this.scheduleDeckPush()
            // The phone page says where alerts go.
            const prefs = this.currentPrefs()
            for (const sink of this.sinks) sink.pushPrefs(prefs)
          }
        })
        .catch(() => {
          this.telegram = { ...this.telegram, at: Date.now(), reading: false }
        })
    }
    return t.linked
  }

  private telegram = { linked: false, at: 0, reading: false }

  /** The lens's Send it to Telegram: the app's deposit card, sent there. */
  private async sendAddressToTelegram(connectionId: string): Promise<Executed> {
    const conn = this.connections.find((c) => c.id === connectionId)
    const name = conn ? this.accountName(conn.id) : 'Sōba'
    const net = !conn
      ? null
      : VENUES[conn.venue].kind === 'wallet'
        ? 'WALLET'
        : conn.venue === 'polymarket'
          ? 'POLY'
          : null
    if (!conn || !net)
      return {
        title: 'Receive',
        target: name,
        result: { ok: false, headline: 'Not sent', detail: 'That app is gone' },
      }
    // Loaded when used: the Telegram side reads this module too.
    const { sendDepositToTelegram } = await import('../telegram/handoff')
    const sent = await sendDepositToTelegram(this.userId, connectionId, net)
    return {
      title: 'Receive',
      target: name,
      mode: conn.mode,
      result: sent.ok
        ? { ok: true, headline: 'Sent to Telegram', detail: 'I’ll say here when it arrives' }
        : { ok: false, headline: 'Not sent', detail: sent.error },
    }
  }

  /**
   * A wallet's or Coinbase's coins as rows, each opening a card of that coin's
   * own actions: on Coinbase, buy more of it and sell it; on a wallet, the swaps
   * that name it. A coin with none opens the app's own swap or send card.
   */
  private coinRows(
    conn: ConnectionRow,
    name: string,
    s: AccountSnapshot | undefined,
    fallback: string | undefined,
    into: Card[],
  ): { text: string; card?: string }[] {
    const wallet = VENUES[conn.venue].kind === 'wallet' ? into.find((c) => c.id === fallback) : undefined
    return (s?.holdings ?? []).slice(0, 6).map((h) => {
      const text = `${h.asset} ${formatQty(h.amount)}${h.valueUsd === null ? '' : ` ${GLYPH.dot} ${formatUsd(h.valueUsd)}`}`
      const actions = wallet
        ? wallet.actions.filter((a) => a.label.split(/\s+/).includes(h.asset))
        : s
          ? this.coinActions(s, h.asset)
          : []
      if (!actions.length) return { text, ...(fallback ? { card: fallback } : {}) }
      const id = `coin:${conn.id}:${h.asset}`
      into.push({
        id,
        kind: 'account',
        title: `${h.asset} ${GLYPH.dot} ${name}`,
        mode: conn.mode,
        app: conn.id,
        body: [{ text, tone: 'bright' }],
        actions: actions.slice(0, 8),
      })
      return { text, card: id }
    })
  }

  /** Buy more of one coin with the quote coin, and sell it back (a Coinbase coin row's own card). */
  private coinActions(s: AccountSnapshot, asset: string): CardAction[] {
    const entry = this.watches.get(s.connectionId)
    const watch = entry?.watch
    if (!entry || !watch?.swap) return []
    const { conn } = entry
    const quote = watch.quoteCoin ?? 'USDC'
    const listed = watch.swapCoins?.()
    if (asset === quote || (listed && !listed.includes(asset))) return []
    const sizes = nearChoices(PRESET_CHOICES.swapUsd, this.prefs.settings.presets.swapUsd)
    const held = s.holdings ?? []
    const quoteOnSpot = held.find((h) => h.asset === quote)?.valueUsd ?? 0
    const ctx = { quote, venue: conn.venue, mode: conn.mode }
    const out: CardAction[] = []
    const price = this.cachedSpotPrice(conn.id, asset)
    if (price) {
      const buy = sizedOffer(sizes, quoteOnSpot, (amountUsd) => {
        const order = { sell: quote, buy: asset, amountUsd }
        return { id: encodeSwap(conn.id, order), ...swapWords(order, { ...ctx, price }) }
      })
      if (buy) out.push(buy)
    }
    const coin = held.find((h) => h.asset === asset && h.amount > 0 && h.valueUsd >= SWAP.minUsd)
    if (coin) {
      const sell = sizedOffer(sizes, coin.valueUsd, (amountUsd) => {
        const order = { sell: asset, buy: quote, amountUsd }
        return {
          id: encodeSwap(conn.id, order),
          ...swapWords(order, { ...ctx, price: coin.valueUsd / coin.amount }),
        }
      })
      if (sell) out.push(sell)
    }
    return out
  }

  /**
   * An app's "New trade" coins: the ones watched, then held,
   * then its network's busiest, at most six, each with Long and Short at the
   * preset sizes, priced on its own network.
   */
  private pickCards(conn: ConnectionRow, watched: string[], into: Card[]): string[] {
    if (this.readOnly) return []
    const watch = this.watches.get(conn.id)?.watch
    // Hyperliquid has its own Testnet; the exchanges' Demo Trading follows real prices.
    const hyperliquid = conn.venue === 'hyperliquid'
    const markets = this.busiestCoins(hyperliquid ? conn.mode : 'live')
    const top = markets.slice(0, LENS_PICKS)
    const positions = this.snapshots.get(conn.id)?.positions ?? []
    const held = positions.map((p) => p.symbol.toUpperCase())
    const listed = (symbol: string) => watch?.lists?.(symbol) !== false
    const shown = [...new Set([...watched, ...held, ...top.map((m) => m.symbol)])]
      .filter(listed)
      .slice(0, LENS_PICKS)
    // Every watched coin gets its card too: the Watchlist opens New trade from any of them.
    const symbols = [...new Set([...shown, ...watched.filter(listed)])]
    const presets = this.prefs.settings.presets
    const spread = presetSpread(PRESET_CHOICES.openMarginUsd, presets.openMarginUsd)
    const name = this.accountName(conn.id)
    return symbols.flatMap((symbol, i) => {
      const market = markets.find((m) => m.symbol === symbol)
      // The account's own price: the sandbox's paper mark, its own position's mark, then its network's
      // (Hyperliquid's list on Hyperliquid; the shared real price on an exchange, as its tap re-prices).
      // Hyperliquid Testnet never borrows the real price: a coin it can't price waits for its list.
      const price =
        watch?.mark?.(symbol) ??
        positions.find((p) => p.symbol.toUpperCase() === symbol)?.markPrice ??
        (hyperliquid ? market?.price : null) ??
        (hyperliquid && conn.mode === 'test' ? null : coins.quote(symbol).price)
      if (!price || !(price > 0)) return []
      const side = this.heldSide(conn.id, symbol)
      const change = market?.change24h
      const sizes = this.fitSpread(conn.id, spread, symbol, price)
      const view = sizes ? null : this.moneyView(conn.id)
      const why = view ? readinessLines(readiness(view, 0)) : sizes ? [] : ['No money free to trade here']
      into.push({
        id: `pick:${conn.id}:${symbol}`,
        kind: 'watch',
        title: symbol,
        mode: conn.mode,
        app: conn.id,
        subject: symbol,
        target: symbol,
        body: [
          {
            text: `${symbol} $${formatUsdPrice(price)}${change == null ? '' : ` ${GLYPH.dot} ${signedPct(change * 100)} today`}`,
            tone: 'bright',
          },
          ...(why.length
            ? why.map((text, k) => ({ text, tone: k === 0 ? ('normal' as const) : ('dim' as const) }))
            : [
                {
                  text: side ? `You hold a ${symbol} ${side}` : `Long or short at ${presets.openLeverage}x`,
                  tone: 'normal' as const,
                },
                { text: name, tone: 'dim' as const },
              ]),
        ],
        row: {
          text: `${symbol} ${GLYPH.dot} $${formatUsdPrice(price)}${side ? ` ${GLYPH.dot} ${side} held` : ''}`,
          rank: i,
        },
        actions: (() => {
          if (!sizes) return []
          const margin = sizes.values[sizes.index] ?? sizes.values[0] ?? 0
          // Long and Short now (swipe the amount), then a limit each way (swipe how far from the market).
          return [
            ...(['long', 'short'] as const).map((s) =>
              withVariants(
                sizes,
                (marginUsd) => this.openAction(conn, symbol, s, marginUsd, price),
                'amount',
              ),
            ),
            ...(['long', 'short'] as const).map((s) =>
              withVariants(
                { values: [...LIMIT_STEPS], index: 1 },
                (pct) => this.openAction(conn, symbol, s, margin, price, pct),
                'limit price',
              ),
            ),
          ]
        })(),
      })
      return shown.includes(symbol) ? [`pick:${conn.id}:${symbol}`] : []
    })
  }

  /** Today's change since midnight, read now and then (`/api/history`'s own sum), for Home's header. */
  private today: {
    usd: number | null
    at: number
    mode: Mode | null
    /** The day's P/L as it went, for More ▸ Today (at most DAY_POINTS). */
    day?: { points: number[]; from: number; to: number }
  } = { usd: null, at: 0, mode: null }

  private todayUsd(): number | null {
    const stale = Date.now() - this.today.at > LENS_TODAY_MS || this.today.mode !== this.mode
    if (stale && !this.readOnly && this.connections.length) {
      const mode = this.mode
      // Another network's figure never stands in for this one's while it loads.
      const usd = this.today.mode === mode ? this.today.usd : null
      this.today = { usd, at: Date.now(), mode }
      void readDay({ portfolio: this.portfolio(), connections: this.connections, live: this.liveValues() })
        .then((d) => {
          if (this.mode !== mode) return
          this.today = { usd: d.todayUsd, at: Date.now(), mode, ...dayArc(d) }
          this.scheduleDeckPush()
        })
        .catch(() => {})
    }
    return this.today.mode === this.mode ? this.today.usd : null
  }

  /**
   * The day so far, read now (Telegram's Today, "how am I doing" by voice):
   * the same figure the lens's Home header shows, which it also refreshes.
   */
  async dayNow(portfolio: Portfolio = this.portfolio()): Promise<DayFigures> {
    const mode = this.mode
    const day = await readDay({
      portfolio,
      connections: this.connections,
      live: this.liveValues(),
      waitMs: DAY_WAIT_MS,
    })
    if (day.todayUsd !== null && this.mode === mode) this.today = { usd: day.todayUsd, at: Date.now(), mode }
    return day
  }

  /**
   * An Activity event, with its account named as it is now: a later second
   * account or a removed one never relabels what already happened.
   */
  private log(input: Parameters<typeof logActivity>[0]): Promise<string> {
    const account =
      input.connectionId || input.venue ? this.accountName(input.connectionId ?? null, input.venue) : null
    return logActivity({ ...input, detail: { ...(account ? { account } : {}), ...input.detail } })
  }

  /**
   * An account as the lens names it: the venue, and which account when the
   * user has more than one there in this network ("Hyperliquid · …4f2a",
   * the address's end, as the website shows it).
   */
  accountName(connectionId: string | null, venue?: VenueId | null): string {
    const conn = connectionId ? this.connections.find((c) => c.id === connectionId) : undefined
    const id = conn?.venue ?? venue
    if (!id) return APP.name
    const name = conn ? walletName(conn) : VENUES[id].name
    const tag = conn ? this.accountTag(conn.id) : undefined
    return tag ? `${name} ${GLYPH.dot} ${tag}` : name
  }

  /**
   * An account's stable short identity when the user has more than one on its
   * venue: the end of its address, as the website shows it ("…4f2a"), longer
   * when two ends match. It never depends on list order, so it never moves.
   */
  private accountTag(connectionId: string): string | undefined {
    const conn = this.connections.find((c) => c.id === connectionId)
    if (!conn) return undefined
    const same = this.connections.filter((c) => c.venue === conn.venue)
    if (same.length < 2) return undefined
    // Two accounts saved under one label are told apart by their own ids instead.
    const label = (c: ConnectionRow) => {
      const own = c.label ?? c.id
      return same.some((o) => o.id !== c.id && (o.label ?? o.id) === own) ? c.id : own
    }
    for (const n of [4, 6, 8, 10]) {
      const end = label(conn).slice(-n)
      if (same.every((c) => c.id === conn.id || label(c).slice(-n) !== end)) return `…${end}`
    }
    return `…${label(conn).slice(-12)}`
  }

  /** How the lens's Activity names accounts and finds the holding an event is about. */
  activityLookups(): ActivityLookups {
    return {
      account: (connectionId, venue) => this.accountName(connectionId, venue),
      holding: (connectionId, instrument, side) => {
        const positions = [...this.snapshots.values()].flatMap((s) => s.positions)
        const coin = instrument.toUpperCase()
        const match = positions.find(
          (p) =>
            (connectionId === null || p.connectionId === connectionId) &&
            (p.instrument.toUpperCase() === coin || p.symbol.toUpperCase() === coin) &&
            (side === undefined || p.side === side),
        )
        return match ? positionCardId(match) : undefined
      },
      // Always its card's id: the glasses offer "View order" only while that card is in the deck
      // (the order still waiting), so a record built before the app's order list refreshed still links.
      order: (connectionId, orderId) => (connectionId ? orderCardId(connectionId, orderId) : undefined),
    }
  }

  /** Shared login warnings keep expiry and revocation visible while balances continue streaming. */
  private expiryCards(): Card[] {
    if (this.readOnly) return []
    return this.connections.flatMap((conn) => {
      const login = this.login(conn.id)
      const action = conn.venue === 'polymarket' ? 'bet' : conn.venue === 'coinbase' ? 'swap' : 'open'
      const blocked = ['approval-expired', 'agent-removed'].includes(login.state)
        ? this.can(conn.id, action).condition
        : null
      const lines = blocked ? conditionLines(blocked) : login.warnings
      return lines.length
        ? [
            {
              id: `login:${conn.id}`,
              kind: 'notice',
              title: walletName(conn),
              mode: conn.mode,
              app: conn.id,
              body: lines.slice(0, 4).map((text) => ({ text, tone: 'normal' as const })),
              actions: [],
            } satisfies Card,
          ]
        : []
    })
  }

  /** Decode only the action's identity. Financial terms are still checked by the existing dispatch. */
  private actionDecision(id: string) {
    const presets = this.prefs.settings.presets
    const position = decodeAction(id, presets)
    if (position) return this.can(position.connectionId, actionForVenue(position.action))
    const funding = decodeFund(id)
    if (funding) return this.can(funding.connectionId, funding.kind === 'topup' ? 'deposit' : 'move')
    const kinds = [
      [decodeCopy(id), 'copy-call'],
      [decodeOpen(id), 'open'],
      [decodeEarnLens(id), 'earn'],
      [decodeCancel(id), 'cancel'],
      [decodePredictionAction(id, presets), 'bet'],
      [decodeBet(id), 'bet'],
      [decodeSwap(id), 'swap'],
      [decodeMove(id), 'move'],
      [decodeSendAction(id), 'send'],
    ] as const
    for (const [target, action] of kinds) if (target) return this.can(target.connectionId, action)
    return null
  }

  private withAvailability(card: Card): Card {
    const decorate = <T extends CardAction>(action: T): T => {
      const decision = this.actionDecision(action.id)
      return {
        ...action,
        ...(decision && !decision.allowed ? { blocked: decision.condition } : {}),
        ...(action.variants ? { variants: action.variants.map(decorate) } : {}),
      }
    }
    return { ...card, actions: card.actions.map(decorate) }
  }

  private readonly walletReady = new Map<string, boolean>()

  private login(connectionId: string) {
    const entry = this.watches.get(connectionId)
    const conn = entry?.conn ?? this.connections.find((c) => c.id === connectionId)
    const pm = conn?.venue === 'polymarket' ? currentTradingAvailability() : null
    return loginOf(conn, entry?.watch, {
      demo: this.readOnly,
      regionBlocked: pm?.state === 'region-blocked' || this.health.get(connectionId)?.regionBlocked,
      restriction:
        pm?.state === 'unverified'
          ? 'region-unverified'
          : pm?.state === 'unconfigured'
            ? 'service-unconfigured'
            : undefined,
      broken: this.health.get(connectionId)?.regionBlocked ? null : this.health.get(connectionId)?.saved,
      walletReady: this.walletReady.get(connectionId),
      walletSwapReady: conn ? walletSwapsOff(conn) === null : false,
      // Hyperliquid unified and portfolio-margin accounts: spot and perps are one balance.
      oneBalance:
        conn?.venue === 'hyperliquid' && this.snapshots.get(connectionId)?.wallets?.canMove === false,
    })
  }

  private can(connectionId: string, action: Action, surface: Surface = 'lens') {
    const conn = this.watches.get(connectionId)?.conn ?? this.connections.find((c) => c.id === connectionId)
    return availability(
      conn?.venue ?? 'hyperliquid',
      networkOf(conn?.mode ?? this.mode),
      action,
      this.login(connectionId),
      surface,
    )
  }

  private refusal(
    connectionId: string,
    action: Action,
    risk = 0,
    surface: Surface = 'lens',
  ): string[] | null {
    const decision = this.can(connectionId, action, surface)
    if (!decision.allowed) {
      const c = decision.condition
      // The glasses say where the fix is ("… on the website", "… in the menu").
      if (surface === 'lens') return [c.copy, ...[lensFixLine(c)].filter((l): l is string => Boolean(l))]
      return conditionLines(c)
    }
    const limit = overLimit(risk, this.prefs.settings.trading.maxOrderUsd)
    if (limit) return limit
    // Is the money where this spends from? While the balance is
    // still being read, the app stays the final check.
    if (risk > 0 && SPENDS_MONEY.has(action)) {
      const view = this.moneyView(connectionId)
      const ready = view ? readiness(view, risk) : null
      if (ready && ready.state !== 'ready' && ready.state !== 'checking') return readinessLines(ready)
    }
    return null
  }

  /**
   * What an app has to spend, for money readiness:
   * free where it trades, cash in its other wallets, what open trades hold,
   * and with `at`, its smallest order on that coin as margin at that leverage.
   * Null where the app reports no free money (wallets, Coinbase): their own
   * sends check the coin they spend.
   */
  private moneyView(
    connectionId: string,
    at?: { symbol: string; price: number; leverage: number },
  ): MoneyView | null {
    const conn = this.connections.find((c) => c.id === connectionId)
    if (!conn) return null
    const app = this.accountName(connectionId)
    const world = conn.mode === 'live' ? 'Real' : 'Demo'
    const s = this.snapshots.get(connectionId)
    if (!s)
      return {
        app,
        world,
        readAt: null,
        totalUsd: null,
        free: null,
        elsewhere: [],
        canMove: false,
        inUseUsd: 0,
        minUsd: null,
      }
    const wallets =
      s.wallets ??
      (typeof s.freeUsd === 'number'
        ? { free: { name: 'trading', usd: s.freeUsd, coin: 'USD' }, elsewhere: [], canMove: false }
        : null)
    if (!wallets) return this.spendView(conn, app, world, s)
    const away = wallets.elsewhere.reduce((sum, w) => sum + w.usd, 0)
    const min = at
      ? (this.watches.get(connectionId)?.watch?.minOrderUsd?.(at.symbol, at.price) ??
        (conn.venue === 'hyperliquid' ? HL_MIN_ORDER_USD : null))
      : null
    return {
      app,
      world,
      readAt: s.asOf,
      totalUsd: s.accountValueUsd,
      free: wallets.free,
      elsewhere: wallets.elsewhere,
      canMove: wallets.canMove,
      inUseUsd: Math.max(0, (s.accountValueUsd ?? 0) - (wallets.free?.usd ?? 0) - away),
      minUsd: min === null ? null : min / Math.max(1, at?.leverage ?? 1),
    }
  }

  /**
   * Readiness for apps that report no free money of their own:
   * Coinbase buys with its cash (USD or USDC), and a wallet spends what it
   * holds but needs its network's fee coin (ETH on EVM, TON on Gram) to send
   * anything. Null for anything else.
   */
  private spendView(
    conn: ConnectionRow,
    app: string,
    world: 'Real' | 'Demo',
    s: AccountSnapshot,
  ): MoneyView | null {
    const base = {
      app,
      world,
      readAt: s.asOf,
      totalUsd: s.accountValueUsd,
      elsewhere: [],
      canMove: false,
      inUseUsd: 0,
      minUsd: null,
    }
    const held = s.holdings ?? []
    if (conn.venue === 'coinbase') {
      const cash = held.filter((h) => COINBASE_CASH.has(h.asset))
      const usd = cash.reduce((sum, h) => sum + h.valueUsd, 0)
      return { ...base, free: { name: 'cash', usd, coin: cash[0]?.asset ?? 'USD' } }
    }
    if (VENUES[conn.venue].kind !== 'wallet') return null
    const coin = conn.venue === 'gram' ? 'TON' : 'ETH'
    const total = s.accountValueUsd ?? 0
    return {
      ...base,
      free: { name: 'wallet', usd: total, coin },
      // Only a wallet that holds something can be short of fees: an empty one needs money first.
      ...(total >= 1
        ? {
            fees: {
              coin,
              have: held.filter((h) => h.asset === coin).reduce((sum, h) => sum + h.amount, 0),
              need: WALLET_FEE_COIN[coin],
            },
          }
        : {}),
    }
  }

  /**
   * A refusal for lack of money, in the app's own words ("Margin is
   * insufficient", Binance -2019), said as readiness says it: where the money
   * is, and the fix. Anything else is left as the app said it.
   */
  private inPlainWords(connectionId: string, result: ActionResult): ActionResult {
    if (result.ok || result.unknown) return result
    if (!NO_MONEY.test(`${result.headline} ${result.detail ?? ''}`)) return result
    const view = this.moneyView(connectionId)
    if (!view) return result
    const [headline, detail] = readinessLines(readiness(view, Number.MAX_SAFE_INTEGER))
    return { ...result, headline: headline ?? result.headline, detail }
  }

  /** Orders checked for money where they spend: why they can't be paid, or null. */
  private unpaid(orders: TradeOrder[]): string | null {
    for (const order of orders) {
      const action = actionForOrder(order)
      const spend = riskUsd(order)
      if (spend <= 0 || !SPENDS_MONEY.has(action)) continue
      const view = this.moneyView(order.connectionId)
      const ready = view ? readiness(view, spend) : null
      if (ready && ready.state !== 'ready' && ready.state !== 'checking')
        return readinessLines(ready).join(' · ')
    }
    return null
  }

  /** An app's readiness for the website (its Home chip and header line), when it isn't ready. */
  private moneyOf(connectionId: string): Pick<PortfolioConnection, 'money'> {
    const view = this.moneyView(connectionId)
    if (!view) return {}
    const ready = readiness(view, 0)
    if (ready.state === 'ready' || ready.state === 'checking') return {}
    return {
      money: { state: ready.state, short: readinessShort(ready), copy: ready.copy, fixCopy: ready.fixCopy },
    }
  }

  /**
   * Hyperliquid said Sōba's key isn't approved on the wallet: check the wallet's
   * approvals now, so the next try gives the reason (removed or expired) and
   * "Approve again", instead of a day later at the daily sweep.
   */
  private notApproved(connectionId: string, result: ActionResult): void {
    if (result.ok || ![result.headline, result.detail].some((line) => line?.startsWith(HL_NOT_APPROVED)))
      return
    const conn = this.connections.find((c) => c.id === connectionId && c.venue === 'hyperliquid')
    if (conn) void recheckAgent(conn).catch(() => {})
  }

  /** Money free to trade with on this app, for a read-back ("$10 of $48 free"), or null. */
  private freeFor(connectionId: string): number | null {
    const s = this.snapshots.get(connectionId)
    if (!s) return null
    return s.wallets ? (s.wallets.free?.usd ?? null) : (s.freeUsd ?? null)
  }

  /**
   * New trade's sizes on this app, as much as fits what's free: the
   * presets at or under it, else the most that fits ("Max"); none when it can't
   * pay for the smallest order (its App home's money row says why). Unchanged
   * while the balance is still being read: the app is the final check.
   */
  private fitSpread(
    connectionId: string,
    spread: { values: number[]; index: number },
    symbol: string,
    price: number,
  ): { values: number[]; index: number } | null {
    const leverage = this.prefs.settings.presets.openLeverage
    const view = this.moneyView(connectionId, { symbol, price, leverage })
    if (!view || view.readAt === null) return spread
    const ready = readiness(view, 0)
    if (ready.state !== 'ready') return null
    const values = spread.values.filter((v) => v <= ready.freeUsd)
    if (values.length) return { values, index: Math.min(spread.index, values.length - 1) }
    return { values: [Math.floor(ready.freeUsd * MAX_SHARE * 100) / 100], index: 0 }
  }

  /**
   * An app's money row, when its main job can't be paid for now: the line, a
   * few words for Home, and where Tap goes (the move in Sōba, the steps in the
   * app, or Add money on the website).
   */
  private moneyRow(
    conn: ConnectionRow,
    swap: string | undefined,
    spot: CardAction[],
    fund?: { card: Card; topUp?: string; funding?: string } | null,
  ): { copy: string; short: string; go: EntryGo } | undefined {
    const view = this.moneyView(conn.id)
    if (!view) return undefined
    const ready = readiness(view, 0)
    if (ready.state === 'ready' || ready.state === 'checking' || ready.state === 'unreadable')
      return undefined
    const name = walletName(conn)
    let go: EntryGo
    if (ready.fix?.kind === 'move') {
      const move = spot.find((a) => decodeMove(a.id)?.order.to === 'perps')
      go =
        fund?.funding && ready.fix.from === 'Funding'
          ? { to: 'action', card: fund.card.id, action: fund.funding }
          : swap && move
            ? { to: 'action', card: swap, action: move.id }
            : { to: 'say', title: `Move on ${name}`, lines: [ready.copy, `Move it on ${name}`] }
    } else if (ready.fix?.kind === 'fund' && fund?.topUp) {
      // Demo money comes from the app itself, here.
      go = { to: 'action', card: fund.card.id, action: fund.topUp }
    } else if (ready.fix?.kind === 'at-app') {
      const steps = MOVE_AT_APP[conn.venue as keyof typeof MOVE_AT_APP]?.steps
      go = {
        to: 'say',
        title: `Move on ${name}`,
        lines: [
          ready.copy,
          `Open ${name}${conn.mode === 'test' ? ' Demo' : ''}`,
          steps ?? `Move it to ${ready.fix.to} there`,
          'It shows here once it’s there',
        ],
      }
    } else {
      go = {
        to: 'say',
        title: 'Add money',
        lines: [ready.copy, 'Add money on the website', `Apps → ${name} → Add money`],
      }
    }
    return { copy: ready.copy, short: readinessShort(ready) ?? ready.copy, go }
  }

  /** While paused, Home's first row says so and offers to resume (final spec, "Home"). */
  private withMute(session: Card, timeZone: string | undefined): Card {
    const until = this.mutedUntil()
    if (until === null) return session
    return {
      ...session,
      body: [
        ...session.body.slice(0, 3),
        { text: `Alerts paused till ${clockTime(until, timeZone)}`, tone: 'dim' },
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
      tips: this.prefs.settings.lens.tips,
      telegram: this.telegramLinked(),
    }
  }

  /** The phone page picked voice's microphone: saved, and the glasses use it from the next command. */
  async setMic(mic: MicSource): Promise<void> {
    if (this.readOnly) return
    const settings = { ...this.prefs.settings, voice: { mic } }
    await setGlassesSettings(this.userId, settings)
    this.setPrefs({ ...this.prefs, settings })
  }

  /** Until when alerts are paused, from the saved settings (null: not paused). For Telegram's Settings. */
  async pausedUntil(): Promise<number | null> {
    const until = (await getAlertPrefs(this.userId)).mutedUntil
    return until !== null && until > Date.now() ? until : null
  }

  /** Whether a pair of glasses is worn and connected now (Telegram's home says where calls go first). */
  get glassesOn(): boolean {
    return this.looking().length > 0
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
    // Call cards show the price now and size copies from it, so their coins stream too; so do
    // coins that shortcuts watch (Mainnet's shared feed; Testnet reads its perp list instead).
    const coinsWatched =
      this.watchlist.some((i) => i.kind === 'coin') ||
      this.calls.length > 0 ||
      (this.mode === 'live' && this.shortcutCoins().length > 0)
    const tokenIds = this.watchlist.flatMap((i) => (i.kind === 'market' ? [i.tokenId] : []))
    const key = `${coinsWatched}|${tokenIds.join(',')}`
    if (key === this.watchKey) return
    this.stopWatchFeeds()
    this.watchKey = key
    const onQuote = () => this.onQuotes()
    if (coinsWatched) this.watchFeeds.push(coins.subscribe(onQuote))
    if (tokenIds.length) {
      this.watchFeeds.push(odds.subscribe(tokenIds, onQuote))
      const refresh = () => {
        void marketInfo(tokenIds).then((infos) => {
          this.marketInfos = infos
          this.scheduleDeckPush()
        })
        void this.readBetMarkets()
      }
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
    this.runShortcuts()
    if (this.sinks.size > 0) this.scheduleDeckPush()
  }

  // ── Shortcuts ──────────────────────────────────────────────────────────

  /** Shortcuts changed (website, phone page, voice): read them again, and tell the phone page. */
  async shortcutsChanged(): Promise<void> {
    if (this.readOnly) return
    this.shortcuts = await listShortcuts(this.userId)
    this.syncWatchFeeds()
    this.syncShortcutTimer()
    this.pushShortcuts()
    // Checked now, not at the next price tick (Hyperliquid's all-mids stream comes about every 12 s):
    // a new rule that is already true (a drop inside its window) fires as it's made.
    this.runShortcuts()
  }

  /** The phone page's list. */
  shortcutSummaries(): ShortcutSummary[] {
    return this.shortcuts.map((s) => ({ id: s.id, name: s.name, sentence: describeShortcut(s), on: s.on }))
  }

  private pushShortcuts(): void {
    const items = this.shortcutSummaries()
    for (const sink of this.sinks) sink.pushShortcuts(items)
  }

  /** Coins named by armed price and move rules: their prices stream even when nothing is held. */
  private shortcutCoins(): string[] {
    const coinsNamed = this.shortcuts.flatMap((s) =>
      s.on && (s.when.k === 'price' || s.when.k === 'move') && s.when.coin ? [s.when.coin.toUpperCase()] : [],
    )
    return [...new Set(coinsNamed)]
  }

  /** A check every few seconds while a rule is armed (a coin not held, funding); snapshots and quotes check sooner. */
  private syncShortcutTimer(): void {
    const armed = this.running && !this.readOnly && this.shortcuts.some((s) => s.on)
    if (armed && !this.shortcutTimer) {
      this.shortcutTimer = setInterval(() => void this.tickShortcuts(), SHORTCUTS.sampleEveryMs)
    } else if (!armed && this.shortcutTimer) {
      clearInterval(this.shortcutTimer)
      this.shortcutTimer = null
    }
  }

  private async tickShortcuts(): Promise<void> {
    const needsPerps = this.shortcuts.some(
      (s) =>
        s.on &&
        (s.when.k === 'funding' || (this.mode === 'test' && (s.when.k === 'price' || s.when.k === 'move'))),
    )
    if (needsPerps) {
      // One shared, cached read per network (no sparklines): cheap at this pace.
      const list = await perpList(this.mode).catch(() => [])
      if (list.length) this.perps = new Map(list.map((m) => [m.symbol.toUpperCase(), m]))
    }
    this.runShortcuts()
  }

  /** A coin's price now: a held position's mark, else the shared Mainnet feed, else this network's perp list. */
  private priceOf(coin: string): number | null {
    const symbol = coin.toUpperCase()
    for (const s of this.snapshots.values()) {
      const held = s.positions.find((p) => p.symbol.toUpperCase() === symbol)
      if (held) return held.markPrice
    }
    // The sandbox's paper account prices every coin itself (Mainnet, moved by the visitor's "what if").
    for (const { watch } of this.watches.values()) {
      const mark = watch?.mark?.(symbol)
      if (mark) return mark
    }
    if (this.mode === 'live') {
      const quote = coins.quote(symbol).price
      if (quote) return quote
    }
    return this.perps.get(symbol)?.price ?? null
  }

  /**
   * A price-move rule fires only once its whole window has been watched: after
   * a restart, or for a new account, that would leave it blind for up to four
   * hours. The minutes before the engine's own samples come from Hyperliquid's
   * 1-minute candles instead (once per coin and network while the engine lives).
   */
  private warmMoves(coins: string[]): void {
    const longest = Math.max(
      0,
      ...this.shortcuts.flatMap((s) => (s.on && s.when.k === 'move' ? [s.when.minutes] : [])),
    )
    if (longest === 0) return
    // Paper accounts are priced from Mainnet; otherwise the network this login shows.
    const paper = [...this.watches.values()].some(({ watch }) => watch?.mark)
    const network: Mode = this.mode === 'live' || paper ? 'live' : 'test'
    const now = Date.now()
    for (const coin of coins) {
      const key = `${network}:${coin.toUpperCase()}:${longest}`
      if (this.warmed.has(key)) continue
      this.warmed.add(key)
      void info[network]
        .candleSnapshot({
          coin: coin.toUpperCase(),
          interval: '1m',
          startTime: now - (longest + WARM_EXTRA_MIN) * 60_000,
          endTime: now,
        })
        .then((rows) => {
          warmPrices(
            this.shortcutMemory,
            coin,
            rows.map((k) => ({ at: k.T, price: Number(k.c) })),
          )
          this.runShortcuts()
        })
        // A coin Hyperliquid doesn't list (an exchange-only one) just waits for its own samples.
        .catch(() => {})
    }
  }

  /** Every armed rule against what the engine sees now (on each snapshot, quote and tick). */
  private runShortcuts(): void {
    if (this.readOnly || !this.running || !this.shortcuts.some((s) => s.on)) return
    const now = Date.now()
    const snapshots = [...this.snapshots.values()]
    const positions = snapshots.flatMap((s) => s.positions)
    this.warmMoves([...new Set([...positions.map((p) => p.symbol.toUpperCase()), ...this.shortcutCoins()])])
    for (const p of positions) samplePrice(this.shortcutMemory, p.symbol, p.markPrice, now)
    for (const coin of this.shortcutCoins()) {
      if (positions.some((p) => p.symbol.toUpperCase() === coin)) continue
      const price = this.priceOf(coin)
      if (price !== null) samplePrice(this.shortcutMemory, coin, price, now)
    }
    const fired = checkShortcuts(this.shortcutMemory, this.shortcuts, {
      now,
      positions,
      predictions: snapshots.flatMap((s) => s.predictions ?? []),
      price: (coin) => this.priceOf(coin),
      fundingHourly: (p) =>
        p.venue === 'hyperliquid' ? (this.perps.get(p.symbol.toUpperCase())?.fundingHourly ?? null) : null,
      apps: this.connections.flatMap((c) => {
        const valueUsd = this.snapshots.get(c.id)?.accountValueUsd
        return valueUsd === null || valueUsd === undefined
          ? []
          : [{ connectionId: c.id, name: walletName(c), valueUsd, freeUsd: this.freeFor(c.id) }]
      }),
    })
    if (fired.length) void this.fireShortcuts(fired)
  }

  /** An order filled: "order filled" rules, once the position it changed has arrived. */
  private shortcutsOnFill(conn: ConnectionRow, fill: Fill): void {
    if (this.readOnly || fill.outcome || !this.shortcuts.some((s) => s.on && s.when.k === 'filled')) return
    setTimeout(() => {
      const positions = this.snapshots.get(conn.id)?.positions ?? []
      const fired = checkFill(this.shortcutMemory, this.shortcuts, fill, positions, Date.now())
      if (fired.length) void this.fireShortcuts(fired)
    }, FILL_SETTLE_MS)
  }

  /**
   * Shortcuts fired: remember it (a once-only one switches itself off), show
   * the most urgent notice like an alert, and propose each trade on its own.
   */
  private async fireShortcuts(fired: ShortcutFire[]): Promise<void> {
    const now = Date.now()
    let switchedOff = false
    for (const { shortcut: s } of fired) {
      s.firedAt = now
      if (!s.repeat && s.on) {
        s.on = false
        switchedOff = true
      }
      void markShortcutFired(s.id, now, !s.repeat).catch(() => {})
    }
    if (switchedOff) {
      this.pushShortcuts()
      this.syncShortcutTimer()
      hub.publishShortcuts(this.userId)
      shortcutEvents.emit('changed', this.userId)
    }
    const muted = this.mutedUntil() !== null
    // Each notice is its own frame and its own Activity event: the lens queues them by urgency.
    for (const fire of fired.filter((f) => f.shortcut.do.k === 'notify')) {
      const words = fireWords(fire)
      await this.logShortcut(fire, words, muted ? 'muted' : 'notified')
      if (!muted)
        this.notify({
          title: words.frame,
          mode: this.mode,
          lines: words.lines,
          summary: words.summary,
          icon: words.icon,
          opens: words.opens,
        })
    }
    for (const fire of fired) if (fire.shortcut.do.k !== 'notify') await this.propose(fire, muted)
    if (fired.length) hub.publishActivity(this.userId)
  }

  private proposeContext(): ProposeContext {
    const tradableHl = (id: string) =>
      this.watches.get(id)?.conn.venue === 'hyperliquid' && this.can(id, 'manage').allowed
    return {
      canTrade: (id) => this.can(id, 'manage').allowed,
      ordersOf: (id) => this.snapshots.get(id)?.orders ?? [],
      hyperliquidFor: (prefer) =>
        prefer && tradableHl(prefer) ? prefer : (this.connections.find((c) => tradableHl(c.id))?.id ?? null),
      appName: (id) => this.accountName(id),
    }
  }

  /**
   * A proposal's frame (final spec, "Alert frames"): the shortcut's name and
   * the network, its deadline on the right; the target and its condition,
   * then the operation and quantity; Skip first, then Review.
   */
  /** A proposal back in the book (a tap that didn't approve it), still on its original deadline. */
  private restoreProposal(id: string, held: HeldProposal): void {
    held.timer = setTimeout(() => void this.expireProposal(id), Math.max(0, held.expiresAt - Date.now()))
    this.proposals.set(id, held)
  }

  private proposalCard(
    id: string,
    words: FireWords,
    proposal: Proposal,
    expiresAt: number,
    version = 1,
  ): Card {
    return {
      ...alertCard(
        {
          title: words.title,
          mode: this.mode,
          // Round 3: what happened, then what it suggests in dollars; the choices below say the rest.
          lines: [words.said, suggests(proposal)],
          summary: words.summary,
          icon: words.icon,
        },
        { id: `sc-${id}`, subject: proposal.coin },
      ),
      actions: [
        {
          id: shortcutActionId(id, version),
          label: proposal.label,
          confirm: proposal.confirm,
          verb: proposal.verb,
          summary: proposal.label,
        },
      ],
      skip: SHORTCUT_SKIP_PREFIX + id,
      expiresAt,
      target: proposal.target,
      account: proposal.account,
    }
  }

  /**
   * One trade, proposed: the alert frame on the lens (Dismiss first), or
   * Telegram with Do it / Skip when no glasses are on, and a toast on open
   * tabs. It waits for its yes until it expires.
   */
  private async propose(fire: ShortcutFire, muted: boolean): Promise<void> {
    const words = fireWords(fire)
    if (muted) {
      await this.logShortcut(fire, words, 'skipped', 'alerts were paused')
      return
    }
    const plan = planProposal(fire, this.proposeContext())
    if (!plan.ok) {
      await this.logShortcut(fire, words, 'skipped', plan.reason)
      return
    }
    // Money where it would spend, checked before it's proposed: one that can't be paid
    // isn't offered; Activity and the bell say why, with the fix.
    const unpaid = this.unpaid(plan.proposal.orders)
    if (unpaid) {
      await this.logShortcut(fire, words, 'skipped', unpaid)
      hub.publishAlert(this.userId, {
        title: words.title,
        lines: [...words.lines, `Not proposed: ${unpaid}`],
        summary: `${words.summary} · ${unpaid}`,
        at: Date.now(),
      })
      return
    }
    const { proposal } = plan
    // Where this shortcut asks (its own setting): glasses only can't ask with them off.
    const askOn = fire.shortcut.askOn
    if (askOn === 'glasses' && this.looking().length === 0) {
      await this.logShortcut(fire, words, 'skipped', 'your glasses were off')
      return
    }
    const id = randomUUID()
    // The deadline is the server's: carried on the card, never reset by the lens.
    const expiresAt = Date.now() + proposal.ttlMs
    const card = this.proposalCard(id, words, proposal, expiresAt)
    const held: HeldProposal = {
      fire,
      proposal,
      words,
      cardId: card.id,
      expiresAt,
      timer: undefined,
      telegram: null,
      activityId: null,
      version: 1,
    }
    held.activityId = await this.logShortcut(fire, words, 'proposed', proposal.label, {
      coin: proposal.coin,
      op: proposal.op,
      label: proposal.label,
      cardId: card.id,
      expiresAt,
    })
    if (!this.running || Date.now() >= expiresAt) {
      await this.settleProposal(held, 'expired', 'no answer in time', 'timer')
      return
    }
    this.proposals.set(id, held)
    this.scheduleDeckPush()
    held.timer = setTimeout(() => void this.expireProposal(id), expiresAt - Date.now())
    hub.publishAlert(this.userId, {
      title: words.title,
      lines: [...words.lines, proposal.label],
      summary: `${words.summary} · ${proposal.label}`,
      at: Date.now(),
    })
    const lenses = this.looking()
    const { lens: onLens, telegram: onTelegram } = askWhere(askOn, lenses.length > 0)
    if (onLens) for (const sink of lenses) sink.pushInterrupt(card)
    if (onTelegram) {
      held.telegram = await telegramProposal(this.userId, {
        id,
        title: words.title,
        lines: words.lines,
        label: proposal.label,
        expiresAt,
      }).catch(() => null)
      this.updateTelegramProposal(held)
    }
    // Asked nowhere (Telegram not linked, glasses off): it says so now, not at its deadline.
    if (!onLens && !held.telegram) {
      const nowhere = this.takeProposal(id)
      if (nowhere)
        await this.settleProposal(
          nowhere,
          'skipped',
          lenses.length ? 'Telegram isn’t linked' : 'no glasses on, and Telegram isn’t linked',
          'timer',
        )
    }
  }

  /** The proposal, once and only while fresh. */
  private takeProposal(id: string): HeldProposal | null {
    const held = this.proposals.get(id)
    if (!held) return null
    this.proposals.delete(id)
    this.scheduleDeckPush()
    clearTimeout(held.timer)
    if (held.expiresAt < Date.now()) {
      void this.settleProposal(held, 'expired', 'no answer in time', 'timer')
      return null
    }
    return held
  }

  /**
   * Yes (a tap on the lens, or Do it in Telegram). Re-planned against the
   * position as it is now (a "stop to entry" stays at entry; half is half of
   * what's open now), then run through the same pipeline as any trade: the
   * cap, the pause and the venue's own checks.
   */
  async confirmShortcut(
    id: string,
    via: 'lens' | 'telegram',
    /** The plan version the tap approves (the lens's review, or Telegram's message: the first). */
    version = 1,
  ): Promise<Executed> {
    const held = this.takeProposal(id)
    if (!held)
      return {
        title: 'request',
        result: { ok: false, headline: 'Request expired', detail: 'Nothing was sent' },
      }
    const s = held.fire.shortcut
    // A tap on an older version never approves a newer plan: it gets the current one to review.
    if (version !== held.version) {
      this.restoreProposal(id, held)
      this.invalidateTelegramProposal(held)
      if (via === 'telegram')
        return {
          title: s.name,
          result: { ok: false, headline: 'Not sent', detail: 'The order changed: review it on your glasses' },
        }
      return {
        title: s.name,
        target: held.proposal.target,
        mode: this.mode,
        result: { ok: false, headline: 'Order changed' },
        changed: {
          card: this.proposalCard(id, held.words, held.proposal, held.expiresAt, held.version),
          actionId: shortcutActionId(id, held.version),
        },
      }
    }
    const reviewed = held.proposal
    const target = this.refreshTarget(held.fire.target)
    const plan = target
      ? planProposal({ ...held.fire, target }, this.proposeContext())
      : ({ ok: false, reason: 'It closed in the meantime' } as const)
    const answer = (result: ActionResult): Executed => ({
      title: s.name,
      target: reviewed.target,
      mode: this.mode,
      result,
      ...(held.activityId ? { record: held.activityId } : {}),
    })
    if (!plan.ok) {
      await this.settleProposal(held, 'failed', plan.reason, via)
      return answer({ ok: false, headline: 'Not sent', detail: plan.reason })
    }
    // The tap approves the reviewed orders only: the same targets, the same quantities, each
    // trigger as shown while it's still valid. Anything else is a new review (final spec).
    const exact = checkProposalOrders(reviewed.orders, plan.proposal.orders, (c, i, side) =>
      this.snapshots.get(c)?.positions.find((p) => p.instrument === i && p.side === side),
    )
    if (!exact) {
      if (via === 'telegram') {
        await this.settleProposal(held, 'failed', 'the order changed since the message', via)
        return answer({ ok: false, headline: 'Not sent', detail: 'The order changed. Nothing was sent' })
      }
      // A new version of the plan, same deadline: only a tap on this version can approve it.
      held.proposal = { ...plan.proposal, ttlMs: reviewed.ttlMs }
      held.version += 1
      this.restoreProposal(id, held)
      this.invalidateTelegramProposal(held)
      return {
        ...answer({ ok: false, headline: 'Order changed' }),
        changed: {
          card: this.proposalCard(id, held.words, held.proposal, held.expiresAt, held.version),
          actionId: shortcutActionId(id, held.version),
        },
      }
    }
    // Every step in order; a later step failing after an earlier one worked is Partly done,
    // and nothing that worked is run again.
    const done: string[] = []
    let failed: ActionResult | null = null
    let last: ActionResult | null = null
    const refused = this.preflight(exact)
    if (refused) {
      await this.settleProposal(held, 'failed', refused.join(' · '), via)
      return answer({ ok: false, headline: 'Not sent', detail: refused.join(' · '), lines: refused })
    }
    for (const order of exact) {
      // Each step's own record points at the run's one event (the proposal's).
      const { result } = await this.runOrder(order, {
        via,
        shortcut: s.id,
        ...(held.activityId ? { run: held.activityId } : {}),
      })
      last = result
      // A step that only part-filled stops the run like a failure (nothing after it runs).
      if (!result.ok || result.outcome === 'partial') {
        failed = result
        break
      }
      done.push(result.headline)
    }
    const result: ActionResult =
      failed && done.length
        ? {
            ok: false,
            outcome: 'partial',
            headline: 'Partly done',
            lines: [
              `${done.join('; ')}; then not done`,
              failed.detail ?? failed.headline,
              'Check the position in Activity',
            ],
          }
        : (last ?? { ok: false, headline: 'Nothing to send' })
    await this.settleProposal(
      held,
      result.outcome === 'partial' ? 'partial' : result.ok ? 'filled' : 'failed',
      result.ok ? reviewed.label : (result.lines?.[0] ?? result.detail ?? result.headline),
      via,
      result,
    )
    return answer(result)
  }

  /** No (Dismiss on the lens, Skip in Telegram): nothing runs; History says Skipped. */
  async skipShortcut(id: string, via: 'lens' | 'telegram'): Promise<boolean> {
    const held = this.takeProposal(id)
    if (!held) return false
    await this.settleProposal(
      held,
      'skipped',
      via === 'lens' ? 'dismissed on the glasses' : 'skipped in Telegram',
      via,
    )
    return true
  }

  private async expireProposal(id: string): Promise<void> {
    const held = this.proposals.get(id)
    if (!held) return
    this.proposals.delete(id)
    this.scheduleDeckPush()
    await this.settleProposal(held, 'expired', 'no answer in time', 'timer')
  }

  private invalidateTelegramProposal(held: HeldProposal): void {
    held.telegramOutcome =
      'Order changed: review it on your glasses. The old approval is no longer available.'
    this.updateTelegramProposal(held)
  }

  private updateTelegramProposal(held: HeldProposal): void {
    if (!held.telegram || !held.telegramOutcome) return
    held.telegramEditing = (held.telegramEditing ?? Promise.resolve())
      .then(async () => {
        // Read the latest outcome when this edit reaches the queue. Earlier retries finish first.
        if (held.telegram && held.telegramOutcome)
          await settleTelegramProposal(
            held.telegram,
            { title: held.words.title, label: held.proposal.label },
            held.telegramOutcome,
          )
      })
      .catch(() => {})
  }

  /**
   * How a proposal ended: its one Activity event updated in place, off the
   * lens (unless answered there: "expired", or "handled" in Telegram), and in
   * its Telegram message.
   */
  private async settleProposal(
    held: HeldProposal,
    outcome: ShortcutOutcome,
    detail: string,
    via: 'lens' | 'telegram' | 'timer',
    /** What the run did, when it ran: its record shows the Result's own words and money. */
    ran?: ActionResult,
  ): Promise<void> {
    const s = held.fire.shortcut
    held.telegramOutcome =
      outcome === 'filled'
        ? `✓ Done${via === 'lens' ? ' on the glasses' : ''}`
        : outcome === 'expired'
          ? 'Expired: nothing was sent'
          : outcome === 'skipped'
            ? `Skipped${via === 'lens' ? ' on the glasses' : ''}: nothing was sent`
            : outcome === 'partial'
              ? `Partly done: ${detail}`
              : `Not done: ${detail}`
    if (held.activityId)
      await updateActivity(held.activityId, this.userId, {
        status: outcome,
        summary:
          outcome === 'filled' ? `${s.name}: ${held.proposal.label}` : `${s.name}: ${outcome}, ${detail}`,
        detail: {
          reason: detail,
          label: held.proposal.label,
          settledVia: via,
          ...(ran
            ? {
                result: [ran.headline, ...(ran.lines ?? [])].filter(Boolean).slice(0, 3),
                ...(ran.filled !== undefined && ran.avgPrice !== undefined
                  ? { valueUsd: ran.filled * ran.avgPrice }
                  : {}),
              }
            : {}),
        },
      }).catch(() => {})
    else await this.logShortcut(held.fire, held.words, outcome, detail)
    hub.publishActivity(this.userId)
    if (via !== 'lens')
      for (const sink of this.sinks) sink.withdraw(held.cardId, via === 'timer' ? 'expired' : 'handled')
    this.updateTelegramProposal(held)
  }

  /** The target as it is now (at confirm), or null when it's gone. */
  private refreshTarget(target: ShortcutTarget): ShortcutTarget | null {
    const positions = [...this.snapshots.values()].flatMap((s) => s.positions)
    const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase()
    switch (target.k) {
      case 'position': {
        const was = target.position
        const now = positions.find(
          (p) =>
            p.connectionId === was.connectionId && p.instrument === was.instrument && p.side === was.side,
        )
        return now ? { k: 'position', position: now } : null
      }
      case 'coin':
        return {
          ...target,
          price: this.priceOf(target.coin) ?? target.price,
          positions: positions.filter((p) => same(p.symbol, target.coin)),
        }
      case 'fill':
        return {
          ...target,
          positions: positions.filter(
            (p) => p.connectionId === target.fill.connectionId && same(p.symbol, target.fill.market),
          ),
        }
      case 'bet': {
        const bet = [...this.snapshots.values()]
          .flatMap((s) => s.predictions ?? [])
          .find((b) => b.connectionId === target.bet.connectionId && b.tokenId === target.bet.tokenId)
        return bet ? { k: 'bet', bet } : null
      }
      case 'app': {
        const valueUsd = this.snapshots.get(target.connectionId)?.accountValueUsd
        return valueUsd === null || valueUsd === undefined ? null : { ...target, valueUsd }
      }
    }
  }

  /** One line of the shortcut's history (Activity, kind `shortcut`). */
  private async logShortcut(
    fire: ShortcutFire,
    words: FireWords,
    outcome: ShortcutOutcome | 'muted',
    detail?: string,
    /** A proposal's coin, operation, label, lens card and deadline (Activity shows it pending). */
    proposal?: Record<string, unknown>,
  ): Promise<string | null> {
    const s = fire.shortcut
    const conn = words.connectionId ? this.watches.get(words.connectionId)?.conn : undefined
    const summary =
      outcome === 'proposed'
        ? `${s.name}: proposed ${detail} (${words.lines[0]})`
        : outcome === 'filled'
          ? `${s.name}: ${detail}`
          : outcome === 'notified' || outcome === 'muted'
            ? words.summary
            : `${s.name}: ${outcome}, ${detail}`
    return this.log({
      userId: this.userId,
      connectionId: conn?.id ?? null,
      venue: conn?.venue ?? null,
      mode: this.mode,
      kind: 'shortcut',
      status: outcome,
      summary,
      detail: {
        shortcutId: s.id,
        name: s.name,
        rule: describeShortcut(s),
        key: fire.key,
        what: words.lines[0],
        reason: detail,
        ...(proposal ?? {}),
      },
    }).catch(() => null)
  }

  /**
   * "Test on glasses": the frame this shortcut would show, on a real target
   * when one is open (so the numbers are real), marked as a test. Its action
   * sends nothing. Lands on the lens, or in Telegram when no glasses are on.
   */
  async testShortcut(id: string): Promise<'lens' | 'telegram' | 'unconfirmed' | null> {
    if (this.readOnly) return null
    if (!this.shortcuts.some((x) => x.id === id)) this.shortcuts = await listShortcuts(this.userId)
    const s = this.shortcuts.find((x) => x.id === id)
    if (!s) return null
    const target = this.sampleTarget(s)
    const title = `Test · ${s.name}`
    let lines: string[]
    let card: Card | null = null
    if (!target) {
      lines = [describeShortcut(s), 'Nothing open fits it right now']
    } else {
      const fire: ShortcutFire = { shortcut: s, key: 'test', target }
      const words = fireWords(fire)
      lines = [...words.lines]
      if (s.do.k !== 'notify') {
        const plan = planProposal(fire, this.proposeContext())
        if (plan.ok) {
          // The real frame, Skip first and a review whose tap sends nothing.
          const proposal = {
            ...plan.proposal,
            confirm: [
              ...plan.proposal.confirm.slice(0, 3),
              { text: 'Test: nothing is sent', tone: 'dim' as const },
            ],
          }
          const real = this.proposalCard('test', { ...words, title }, proposal, Date.now() + proposal.ttlMs)
          card = {
            ...real,
            id: `sc-test-${Date.now()}`,
            actions: real.actions.map((a) => ({ ...a, id: SHORTCUT_TEST })),
          }
          lines = [lines[0] ?? '', plan.proposal.label]
        } else lines = [lines[0] ?? '', `Would skip: ${plan.reason}`]
      }
    }
    card ??= alertCard(
      { title, mode: this.mode, lines, summary: title, icon: s.do.k === 'notify' ? 'bell' : 'warning' },
      { id: `alert-test-${Date.now()}` },
    )
    const lenses = this.looking()
    if (lenses.length > 0) {
      for (const sink of lenses) sink.pushInterrupt(card)
      return 'lens'
    }
    const sent = await telegramNotice(this.userId, 'alert', {
      title: `${title} (nothing is sent)`,
      text: lines,
    }).catch(() => 'unconfirmed' as const)
    return sent === 'sent' ? 'telegram' : sent === 'unconfirmed' ? 'unconfirmed' : null
  }

  /** Something real this shortcut could fire on now, for its test. */
  private sampleTarget(s: Shortcut): ShortcutTarget | null {
    const snapshots = [...this.snapshots.values()]
    const positions = snapshots.flatMap((x) => x.positions)
    const when = s.when
    const same = (a: string, b?: string) => !b || a.toUpperCase() === b.toUpperCase()
    switch (when.k) {
      case 'liq':
      case 'roi':
      case 'pnl':
      case 'funding': {
        const p = positions.find((x) => same(x.symbol, when.coin) && (!when.side || x.side === when.side))
        return p ? { k: 'position', position: p } : null
      }
      case 'price':
      case 'move':
      case 'phrase': {
        const coin = when.coin ?? positions[0]?.symbol
        const price = coin ? this.priceOf(coin) : null
        return coin && price !== null
          ? {
              k: 'coin',
              coin: coin.toUpperCase(),
              price,
              positions: positions.filter((p) => same(p.symbol, coin)),
            }
          : null
      }
      case 'filled': {
        const p = positions.find((x) => same(x.symbol, when.coin))
        if (!p) return null
        const fill = {
          connectionId: p.connectionId,
          orderId: null,
          fillId: 'test',
          market: p.symbol,
          side: p.side === 'long' ? ('buy' as const) : ('sell' as const),
          size: p.size,
          price: p.markPrice,
          valueUsd: null,
          at: Date.now(),
        }
        return { k: 'fill', fill, positions: [p] }
      }
      case 'odds': {
        const bet = snapshots
          .flatMap((x) => x.predictions ?? [])
          .find((b) => !when.tokenId || b.tokenId === when.tokenId)
        return bet ? { k: 'bet', bet } : null
      }
      case 'balance': {
        const conn = this.connections.find((c) => !when.connectionId || c.id === when.connectionId)
        const valueUsd = conn ? this.snapshots.get(conn.id)?.accountValueUsd : null
        return conn && valueUsd !== null && valueUsd !== undefined
          ? { k: 'app', connectionId: conn.id, name: walletName(conn), valueUsd }
          : null
      }
    }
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
      await this.log({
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
    if (muted) return
    // Each one is its own frame; the lens shows them one at a time, risk first.
    for (const trigger of shown)
      this.notify({
        ...describeTrigger(trigger, items, {
          liqWithinPct: this.prefs.settings.alerts.liquidation.withinPct,
          movePct: this.prefs.settings.alerts.move.pct,
        }),
        opens: this.openFor(trigger),
      })
  }

  /** The holding a trigger is about, when it's still open (its frame offers View position). */
  private openFor(trigger: Trigger): string | undefined {
    if (trigger.kind === 'liquidation' || trigger.kind === 'move') return positionCardId(trigger.position)
    if (trigger.kind === 'odds') return predictionCardId(trigger.prediction)
    return undefined
  }

  /**
   * A notice on the lens (it waits for a passive screen there), as a toast on
   * open website tabs, and in Telegram. `card` sets its lens id (`fill:` ids batch).
   */
  private notify(
    text: AlertText,
    options: {
      telegram?: boolean
      lens?: boolean
      card?: { id: string; subject?: string; fill?: Card['fill'] }
    } = {},
  ): void {
    if (this.mutedUntil() !== null) return
    const card = alertCard(text, options.card ?? {})
    if (options.lens !== false) for (const sink of this.looking()) sink.pushInterrupt(card)
    hub.publishAlert(this.userId, {
      title: text.title,
      lines: text.lines,
      summary: text.summary,
      replaces: text.replaces,
      about: text.about ? { mode: text.mode, ...text.about } : undefined,
      at: Date.now(),
    })
    if (options.telegram !== false)
      void telegramNotice(this.userId, 'alert', { title: text.title, text: text.lines })
  }

  // ── Telegram calls ─────────────────────────────────────────────────────

  /**
   * Apps in the viewed mode that can open this coin: trading enabled, the
   * market listed, and money free there. Each copies the preset, or
   * all that's free when that's less; an app without enough isn't offered.
   */
  private copyVenues(call: CallRow): CopyVenue[] {
    return this.connections.flatMap((conn) => {
      const watch = this.watches.get(conn.id)?.watch
      if (!PROVIDER[conn.venue].actions.includes('copy-call') || watch?.lists?.(call.symbol) === false)
        return []
      const marginUsd = this.copyMargin(conn.id)
      if (marginUsd === null) return []
      return [{ connectionId: conn.id, venue: conn.venue, mode: conn.mode, marginUsd }]
    })
  }

  /** A call's copy margin on one app: the preset, all that's free when less, or null when nothing is. */
  private copyMargin(connectionId: string): number | null {
    const preset = this.prefs.settings.presets.copyMarginUsd
    const free = this.freeFor(connectionId)
    // Still being read: the preset, and the app is the final check.
    if (free === null) return preset
    if (free >= preset) return preset
    const most = Math.floor(free * MAX_SHARE * 100) / 100
    return most >= 1 ? most : null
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
        noMoney: this.connections.some(
          (conn) =>
            PROVIDER[conn.venue].actions.includes('copy-call') &&
            this.watches.get(conn.id)?.watch?.lists?.(call.symbol) !== false &&
            this.copyMargin(conn.id) === null,
        ),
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
    if (card) for (const sink of this.looking()) sink.pushInterrupt(card)
  }

  /**
   * A call's copy offers for Telegram: the lens card's own copy actions,
   * so the sizes and the read-back are word for word the glasses'. Null when
   * the call moved on; no offers comes with the card's reason ("too late…").
   */
  async callOffers(callId: string): Promise<{
    offers: { connectionId: string; venue: VenueId; mode: Mode; label: string; confirm: string[] }[]
    reason: string | null
  } | null> {
    const release = this.retain()
    try {
      await this.syncing
      await this.settle(LIVE.firstReadWaitMs)
      this.calls = await armedCalls(this.userId)
      this.syncWatchFeeds()
      const call = this.calls.find((c) => c.id === callId)
      const card = call && this.callCards().find((c) => c.id === `call:${callId}`)
      if (!call || !card) return null
      const venues = this.copyVenues(call)
      const offers = card.actions.flatMap((a) => {
        const copy = decodeCopy(a.id)
        const venue = copy && venues.find((v) => v.connectionId === copy.connectionId)
        return copy && venue
          ? [
              {
                connectionId: copy.connectionId,
                venue: venue.venue,
                mode: venue.mode,
                label: a.label,
                confirm: (a.confirm ?? []).map((l) => l.text),
              },
            ]
          : []
      })
      return { offers, reason: offers.length ? null : (card.body[3]?.text ?? null) }
    } finally {
      release()
    }
  }

  /** Copy a call from Telegram: the same path, checks and receipts as a copy on the glasses. */
  async copyFromTelegram(callId: string, connectionId: string): Promise<Executed> {
    const release = this.retain()
    try {
      await this.syncing
      await this.settle(LIVE.firstReadWaitMs)
      this.calls = await armedCalls(this.userId)
      return await this.executeCopy(callId, connectionId, 'telegram')
    } finally {
      release()
    }
  }

  /** Copy a call on one app: margin and leverage from the presets, the call's stop and first target. */
  private async executeCopy(
    callId: string,
    connectionId: string,
    via: 'lens' | 'telegram' = 'lens',
  ): Promise<Executed> {
    const call = this.calls.find((c) => c.id === callId)
    const entry = this.watches.get(connectionId)
    const title = entry ? walletName(entry.conn) : 'Telegram call'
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
    // The preset, or all that's free when less: the size the button said.
    const margin = this.copyMargin(connectionId) ?? presets.copyMarginUsd
    const blocked = this.refusal(connectionId, 'copy-call', margin)
    if (blocked) return { title, result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] } }
    const { conn } = entry
    const open = entry.watch.open
    const leverage = copyLeverage(call, presets)
    const order: OpenOrder = {
      symbol: call.symbol,
      side: call.side,
      sizeUsd: margin * leverage,
      leverage,
      stop: call.stop,
      takeProfit: call.targets[0] ?? null,
    }
    const clientRef = newClientRef()
    const before = this.heldSize(conn.id, call.symbol)
    const sent = price ? ((call.side === 'long' ? 1 : -1) * order.sizeUsd) / price : undefined
    const copied = await this.sendMoney({
      conn,
      title,
      target: call.symbol,
      kind: 'copy',
      label: headline(ticketFromRow(call)),
      instrument: call.symbol,
      clientRef,
      detail: {
        via,
        callId: call.id,
        call: headline(ticketFromRow(call)),
        from: call.sourceTitle,
        before,
        sent: sent ?? null,
      },
      // A copy started from Telegram answers there; only a failure gets its own message.
      receipt: false,
      send: () =>
        this.sending(conn.id, open({ ...order, clientRef })).then((r) => this.remembered(connectionId, r)),
      evidence: this.orderEvidence(conn.id, call.symbol, clientRef, before, sent),
      after: async (result) => {
        if (result.ok) {
          const settled = await settleCall(call.id, 'copied', {
            copyConnectionId: conn.id,
            copyVenue: conn.venue,
            copyMode: conn.mode,
            copyRef: result.venueRef ?? null,
            copyFillPrice: (result as OpenResult).fillPrice ?? null,
            copySize: (result as OpenResult).size ?? null,
          })
          if (settled) void refreshStatus(settled)
        }
        return undefined
      },
    })
    if (copied.state === 'failed')
      void telegramNotice(this.userId, 'receipt', {
        title: `${title}: copy failed`,
        text: [
          `${headline(ticketFromRow(call))} from ${call.sourceTitle}`,
          [copied.result.headline, copied.result.detail].filter(Boolean).join(' · '),
        ],
      })
    await this.callsChanged()
    return copied
  }

  private async executeIgnore(callId: string): Promise<Executed> {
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
  private async executeSend(connectionId: string, contactId: string): Promise<Executed> {
    const conn = this.connections.find((c) => c.id === connectionId)
    const contact = this.contacts.find((c) => c.id === contactId)
    const title = conn ? walletName(conn) : 'Sōba'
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
    // The same wallet job as a swap: Waiting in Activity now, its outcome written into that event.
    return this.startWalletJob(conn.id, {
      kind: 'send',
      what: words.label.replace(/^Send /, ''),
      prompts: 1,
      detail: { to: contact.name, address: contact.address, amount: contact.amount, asset: contact.asset },
      run: (c) => runSend(c, contact, route.chain),
    })
  }

  /** `timeZone`: the glasses', for any clock time in the receipt. */
  /**
   * A tap from the lens. `terms` are what its read-back showed: position and
   * bulk actions run exactly those, or send nothing and answer with a new
   * review (final spec, "Reviewed terms").
   */
  async execute(actionId: string, timeZone?: string, terms?: string): Promise<Executed> {
    if (this.readOnly) {
      return {
        title: 'demo',
        result: { ok: false, headline: 'Not sent', detail: 'The demo is read-only: link your own to trade' },
      }
    }
    const decision = this.actionDecision(actionId)
    if (decision && !decision.allowed)
      return {
        title: VENUES[decision.condition.app].name,
        mode: this.mode,
        result: {
          ok: false,
          headline: decision.condition.copy,
          detail: decision.condition.fixCopy ?? undefined,
        },
      }
    if (actionId === MUTE_ACTION || actionId === UNMUTE_ACTION) {
      const until = await this.mute(actionId === MUTE_ACTION)
      return {
        title: 'alerts',
        mode: this.mode,
        result:
          until === null
            ? { ok: true, headline: 'Alerts and requests resumed', detail: 'New notices show on the lens' }
            : {
                ok: true,
                headline: `Paused till ${clockTime(until, timeZone)}`,
                detail: 'Notices and requests wait in Activity',
              },
      }
    }
    if (actionId.startsWith(SHORTCUT_PREFIX)) {
      const [id = '', v] = actionId.slice(SHORTCUT_PREFIX.length).split('|v')
      return this.confirmShortcut(id, 'lens', v ? Number(v) : 1)
    }
    if (actionId === SHORTCUT_TEST)
      return {
        title: 'Shortcut test',
        result: { ok: true, headline: 'Test only', detail: 'Nothing was sent' },
      }
    const bulk = (Object.keys(BULK) as BulkKind[]).find(
      (k) => actionId === BULK[k] || actionId.startsWith(`${BULK[k]}:`),
    )
    if (bulk) return this.executeBulk(bulk, terms, actionId.slice(BULK[bulk].length + 1) || undefined)
    const copy = decodeCopy(actionId)
    if (copy) return this.executeCopy(copy.callId, copy.connectionId)
    const ignore = decodeIgnore(actionId)
    if (ignore) return this.executeIgnore(ignore)
    const presets = this.prefs.settings.presets
    const send = decodeSendAction(actionId)
    if (send) return this.executeSend(send.connectionId, send.contactId)
    const toTelegram = decodeAddressToTelegram(actionId)
    if (toTelegram) return this.sendAddressToTelegram(toTelegram)
    const claimLink = decodeClaimToTelegram(actionId)
    if (claimLink) return this.sendClaimToTelegram(claimLink)
    const earning = decodeEarnLens(actionId)
    if (earning) return this.executeLensEarn(earning, actionId, terms)
    const betting = decodeBet(actionId)
    if (betting) return this.executeLensBet(betting, actionId, terms)
    const prediction = decodePredictionAction(actionId, presets)
    if (prediction)
      return this.executePrediction(prediction.connectionId, prediction.action, {}, { terms, actionId })
    if (actionId.startsWith(VOICE_PREFIX)) return this.executeVoice(actionId, timeZone)
    const opening = decodeOpen(actionId)
    if (opening) {
      const mode = this.watches.get(opening.connectionId)?.conn.mode ?? this.mode
      const mark = await this.markOf(opening.connectionId, opening.symbol)
      if (mark === null)
        return { title: 'Sōba', result: { ok: false, headline: `No price for ${opening.symbol} right now` } }
      // The reviewed stop and target, while still valid at this price; otherwise a new review.
      const order = checkOpenTerms(
        this.asOpened(opening.connectionId, presetOpen({ ...opening, mark }, presets)),
        unsealTerms(actionId, terms) ?? undefined,
        mark,
      )
      const conn = this.watches.get(opening.connectionId)?.conn
      if (!order) {
        if (!conn)
          return { title: 'open', result: { ok: false, headline: 'Not sent', detail: 'That app is gone' } }
        const action = this.openAction(
          conn,
          opening.symbol,
          opening.side,
          opening.marginUsd,
          mark,
          opening.limitPct,
        )
        return {
          title: opening.symbol,
          target: opening.symbol,
          mode,
          result: { ok: false, headline: 'Order changed' },
          changed: {
            card: {
              id: `open-${opening.symbol}`,
              kind: 'notice',
              title: opening.symbol,
              target: opening.symbol,
              mode,
              body: action.confirm.length ? action.confirm : [{ text: action.label, tone: 'bright' }],
              actions: [action],
            },
            actionId,
          },
        }
      }
      return this.runOpen(opening.connectionId, order, { via: 'lens', mode })
    }
    const swapping = decodeSwap(actionId)
    if (swapping)
      return this.isWallet(swapping.connectionId)
        ? this.startWalletSwap(swapping.connectionId, swapping.order, { via: 'lens' })
        : this.runMove(swapping.connectionId, { kind: 'swap', order: swapping.order }, { via: 'lens' })
    const moving = decodeMove(actionId)
    if (moving)
      return this.runMove(moving.connectionId, { kind: 'transfer', order: moving.order }, { via: 'lens' })
    const funding = decodeFund(actionId)
    if (funding) return this.fund(funding, { via: 'lens' })
    const cancelling = decodeCancel(actionId)
    if (cancelling) {
      const order = this.snapshots
        .get(cancelling.connectionId)
        ?.orders?.find((o) => o.orderId === cancelling.orderId)
      if (!order)
        return {
          title: 'Sōba',
          result: { ok: false, headline: 'That order is gone', detail: 'It filled or was cancelled' },
        }
      return this.runCancel(cancelling.connectionId, order, { via: 'lens' })
    }
    const decoded = decodeAction(actionId, presets)
    if (!decoded)
      return {
        title: 'action',
        result: { ok: false, headline: 'Not sent', detail: 'That action is no longer available' },
      }
    // From the lens: Activity, Just happened and the demo guide say it was done on the glasses.
    return this.runVenueAction(
      decoded.connectionId,
      decoded.action,
      { via: 'lens' },
      { terms, cardId: actionId },
    )
  }

  /** A checked action on one position (a preset from the card, or a spoken ticket). */
  private async runVenueAction(
    connectionId: string,
    action: VenueAction,
    extra: Record<string, unknown> = {},
    /**
     * `result: false` skips the Result's fresh read (a bulk run reports counts
     * instead). `terms`: what the lens's read-back showed; the action runs
     * exactly those, or nothing runs and a new review comes back.
     */
    opts: { result?: boolean; terms?: string; cardId?: string } = {},
  ): Promise<Executed> {
    const entry = this.watches.get(connectionId)
    const snapshot = this.snapshots.get(connectionId)
    const { instrument, side } = action
    const position = snapshot?.positions.find((p) => p.instrument === instrument && p.side === side)
    if (!entry?.watch || !position) {
      return {
        title: 'position',
        result: { ok: false, headline: 'Not sent', detail: 'That position is gone: it may have closed' },
      }
    }
    const { conn, watch } = entry
    const title = walletName(conn)
    const target = position.symbol
    // A tap from a card carries its terms; a held review (voice, a shortcut, a bulk set) carries
    // its exact size: either way, the position must still be the one reviewed.
    const exact = opts.cardId
      ? checkPositionTerms(position, action, unsealTerms(opts.cardId, opts.terms) ?? undefined)
      : stillReviewed(position, action)
        ? concreteAction(position, action)
        : null
    if (!exact) {
      // The position moved under the review (a fill, a new stop): nothing goes out; read it again.
      const card = positionCard(
        position,
        this.prefs.settings.presets,
        this.accountName(connectionId),
        this.accountTag(connectionId),
      )
      const actionId = opts.cardId ?? ''
      const still = card.actions.some((a) => a.id === actionId || a.variants?.some((v) => v.id === actionId))
      return still
        ? {
            title,
            target,
            mode: conn.mode,
            result: { ok: false, headline: 'Order changed' },
            changed: { card, actionId },
          }
        : {
            title,
            target,
            mode: conn.mode,
            result: { ok: false, headline: 'Not sent', detail: 'The position changed: review it again' },
          }
    }
    const blocked =
      checkVenueAction(position, exact) ??
      this.refusal(conn.id, actionForVenue(exact), riskUsd({ kind: 'venue', connectionId, action: exact }))
    if (blocked)
      return {
        title,
        target,
        mode: conn.mode,
        result: { ok: false, headline: blocked[0] ?? 'Not sent', detail: blocked[1] },
      }
    const execute = watch.execute
    if (!execute)
      return {
        title,
        target,
        mode: conn.mode,
        result: { ok: false, headline: 'Not sent', detail: 'Trading is off for this account' },
      }
    const sentAt = Date.now()
    const clientRef = newClientRef()
    const before = this.heldSize(conn.id, position.symbol)
    // A close is an order: it can be found by Sōba's id, and it moves the position by what it closes.
    const closing = exact.kind === 'close' ? (exact.size ?? (position.size * exact.percent) / 100) : 0
    const sent = closing ? (position.side === 'long' ? -closing : closing) : undefined
    return this.sendMoney({
      conn,
      title,
      target,
      kind: action.kind,
      label: venueActionLabel(exact, position),
      instrument: position.symbol,
      clientRef,
      detail: { action: exact, before, sent: sent ?? null, ...extra },
      send: () =>
        this.sending(conn.id, execute(exact, position, { clientRef })).then((r) =>
          this.remembered(connectionId, r),
        ),
      evidence:
        exact.kind === 'close'
          ? this.orderEvidence(conn.id, position.symbol, clientRef, before, sent)
          : undefined,
      after: async (result) => {
        // Until the venue's next read, the cached position carries what this step is known to have
        // done, so the next step of the same plan is checked against it (a stop cleared, then set).
        if (
          result.ok &&
          (exact.kind === 'clearStop' ||
            exact.kind === 'clearTarget' ||
            exact.kind === 'stop' ||
            exact.kind === 'target')
        ) {
          if (exact.kind === 'clearStop' || exact.kind === 'stop')
            this.invalidateProtection(connectionId, exact.instrument, exact.side)
          const held = snapshot?.positions
          const at =
            held?.findIndex((p) => p.instrument === position.instrument && p.side === position.side) ?? -1
          if (held && at >= 0) held[at] = afterStep(held[at]!, exact)
        }
        if (result.ok && opts.result !== false)
          await this.resultWords(result, connectionId, exact, position, watch, sentAt)
        void watch.refresh()
        return {
          lines: result.lines ?? [],
          // The numbers Activity says it in: what filled, at what price, for how much, and its P/L.
          ...(result.filled !== undefined && result.avgPrice !== undefined
            ? {
                outcome: {
                  size: result.filled,
                  price: result.avgPrice,
                  valueUsd: result.filled * result.avgPrice,
                  ...(result.pnlUsd !== undefined
                    ? { pnlUsd: result.pnlUsd, pnlAfterFees: result.pnlAfterFees === true }
                    : {}),
                },
              }
            : {}),
        }
      },
    })
  }

  // ── Money menu (Lens 2.0): Protect all · Lock profits · Close all ─────────

  /**
   * Every step of a multi-step plan checked before the first is sent (final
   * spec: "Validate the entire bulk/multi-step plan before its first dispatch"):
   * the account can trade, the order fits the limits, the position allows it.
   * The first refusal as its lines (the reason, then its fix), or null when every step can go.
   */
  private preflight(orders: TradeOrder[]): string[] | null {
    // Each step is checked against the position as the steps before it will have left it
    // (a stop cleared, then a new one set; a part closed, then a stop on the rest).
    const after = new Map<string, Position>()
    for (const order of orders) {
      const blocked = this.refusal(order.connectionId, actionForOrder(order), riskUsd(order))
      if (blocked) return blocked.length ? blocked : ['Not allowed']
      if (order.kind !== 'venue') continue
      const { action } = order
      const key = `${order.connectionId}|${action.instrument}|${action.side}`
      const position =
        after.get(key) ??
        this.snapshots
          .get(order.connectionId)
          ?.positions.find((p) => p.instrument === action.instrument && p.side === action.side)
      if (!position) return [`${action.instrument} ${action.side} is gone`]
      const refused = checkVenueAction(position, action)
      if (refused) return [`${position.symbol} ${position.side}: ${refused[0] ?? 'not allowed'}`]
      if (!stillReviewed(position, action))
        return [`${position.symbol} ${position.side} changed since the review`]
      after.set(key, afterStep(position, action))
    }
    return null
  }

  /**
   * What a money menu item would do right now, on every app in this network.
   * Worked out again when it's confirmed, so it never acts on a stale list.
   */
  private bulkPlan(kind: BulkKind, connectionId?: string): { position: Position; action: VenueAction }[] {
    const stop = this.prefs.settings.presets.stopDistancePct
    const positions = [...this.snapshots.values()]
      .filter((s) => !connectionId || s.connectionId === connectionId)
      .flatMap((s) => s.positions)
      // The demo shows the real read-back; sending it then says the demo is read-only.
      .filter((p) => this.readOnly || this.can(p.connectionId, 'manage').allowed)
      .sort(byUrgency)
    const target = (p: Position) => ({ instrument: p.instrument, side: p.side })
    // Stop at entry: as far from the mark as the entry is (a winner's entry is on the safe side).
    const toEntry = (p: Position) => (Math.abs(p.markPrice - p.entryPrice) / p.markPrice) * 100
    switch (kind) {
      case 'protect':
        return positions
          .filter((p) => p.stopPrice === null)
          .map((p) => ({ position: p, action: { ...target(p), kind: 'stop' as const, distancePct: stop } }))
      case 'lock':
        return positions
          .filter((p) => p.stopPrice === null && p.unrealizedPnlUsd > 0 && toEntry(p) >= BULK_MIN_ENTRY_PCT)
          .map((p) => ({
            position: p,
            // The entry price itself (as the review prints it), never rebuilt from a rounded distance.
            action: {
              ...target(p),
              kind: 'stop' as const,
              distancePct: Number(toEntry(p).toFixed(2)),
              price: venuePrice(p, p.entryPrice),
            },
          }))
      case 'close':
        return positions.map((p) => ({
          position: p,
          action: { ...target(p), kind: 'close' as const, percent: 100 },
        }))
    }
  }

  /**
   * The read-back for a money action over several positions, or why there's
   * nothing to do: across every app (a Shortcut), or one app's "Protect N
   * without a stop" from its home (`connectionId`).
   */
  bulkCard(kind: BulkKind, connectionId?: string): { card: Card; open?: string } {
    const plan = this.bulkPlan(kind, connectionId)
    const n = plan.length
    const s = n === 1 ? '' : 's'
    const name = BULK_NAME[kind]
    if (n === 0) {
      return {
        card: {
          id: `bulk-${kind}-${Date.now()}`,
          kind: 'notice',
          title: name,
          body: [
            { text: BULK_NOTHING[kind], tone: 'bright' },
            { text: 'Nothing to do', tone: 'dim' },
          ],
          actions: [],
        },
      }
    }
    // The review names every perp it covers (final spec, "Bulk"): "BTC short, ETH long, NEAR short",
    // with account tags when there's more than one account. A set too long for the lens isn't sent from it.
    const stop = this.prefs.settings.presets.stopDistancePct
    const total = [...this.snapshots.values()]
      .filter((x) => !connectionId || x.connectionId === connectionId)
      .flatMap((x) => x.positions).length
    const others = total - n
    const accounts = new Set(plan.map(({ position: p }) => p.connectionId))
    // Whole entries per line ("ETH short" never splits), each account's last one tagged when there are several.
    const entries = [...accounts].flatMap((connectionId) => {
      const names = plan
        .filter(({ position: p }) => p.connectionId === connectionId)
        .map(({ position: p }) => `${p.symbol} ${p.side}`)
      // Every group says whose it is: the address end, or the venue when it's the only account there.
      const venue = plan.find(({ position: p }) => p.connectionId === connectionId)!.position.venue
      const tag = accounts.size > 1 ? (this.accountTag(connectionId) ?? VENUES[venue].name) : undefined
      return tag ? [...names.slice(0, -1), `${names[names.length - 1]} ${GLYPH.dot} ${tag}`] : names
    })
    const members: string[] = []
    for (const entry of entries) {
      const line = members[members.length - 1]
      if (line !== undefined && lensSafe(`${line}, ${entry}`).length <= 40)
        members[members.length - 1] = `${line}, ${entry}`
      else members.push(entry)
    }
    const what =
      kind === 'protect'
        ? `Add stops to ${n} position${s} at ${stop}%`
        : kind === 'lock'
          ? `Add entry stops to ${n} winning position${s}`
          : `Close ${n} position${s} ${GLYPH.dot} ~${formatUsd(plan.reduce((sum, { position: p }) => sum + p.size * p.markPrice, 0))} at market`
    const rest =
      others === 0
        ? ''
        : kind === 'close'
          ? `${others} other position${others === 1 ? ' stays' : 's stay'} open`
          : `${others} other position${others === 1 ? ' stays' : 's stay'} unchanged`
    const where = [...accounts].map((c) => this.accountName(c)).join(', ')
    const last =
      kind === 'protect'
        ? `${where} ${GLYPH.dot} ${modeLabelFor(plan[0]!.position.venue, this.mode)}`
        : kind === 'lock'
          ? 'Fees and slippage still apply'
          : where
    const id = connectionId ? `${BULK[kind]}:${connectionId}` : BULK[kind]
    const card = (confirm: CardLine[], actions: boolean): Card => ({
      id: connectionId ? `bulk-${kind}:${connectionId}` : `bulk-${kind}`,
      kind: 'notice',
      title: name,
      mode: this.mode,
      // One account: the header names it ("Review Hyperliquid · TEST"); several: each group is tagged below.
      target:
        accounts.size === 1
          ? [VENUES[plan[0]!.position.venue].name, this.accountTag(plan[0]!.position.connectionId)]
              .filter(Boolean)
              .join(' ')
          : 'positions',
      account: where,
      body: confirm,
      actions: actions
        ? [
            {
              id,
              label: what,
              summary: what,
              verb: kind === 'close' ? 'send' : 'add stops',
              terms: sealTerms(id, bulkTerms(plan)),
              confirm,
            },
          ]
        : [],
    })
    if (members.length > 3)
      return {
        card: card(
          [
            { text: 'Review this trade on the website', tone: 'bright' },
            { text: `${n} positions don't fit on the lens`, tone: 'normal' },
            { text: 'Nothing was sent', tone: 'dim' },
          ],
          false,
        ),
      }
    const confirm: CardLine[] =
      members.length === 1
        ? [
            { text: what, tone: 'bright' },
            { text: members[0] ?? '', tone: 'normal' },
            { text: rest || where, tone: 'normal' },
            { text: last, tone: 'dim' },
          ]
        : [
            // The whole set needs the room: counts move into the first line, and the
            // account or qualifier takes the last line when two lines name them all.
            { text: others ? what.replace(`${n} `, `${n} of ${total} `) : what, tone: 'bright' },
            ...members.map((text) => ({ text, tone: 'normal' as const })),
            ...(members.length === 2 ? [{ text: last, tone: 'dim' as const }] : []),
          ]
    return { card: card(confirm.slice(0, 4), true), open: id }
  }

  /**
   * Runs a confirmed money menu item on exactly the reviewed set, one perp at
   * a time, each stop at its reviewed price. A different set now (a perp
   * opened or closed, a size changed) sends nothing and comes back as a new review.
   */
  private async executeBulk(kind: BulkKind, terms?: string, connectionId?: string): Promise<Executed> {
    const title = BULK_NAME[kind]
    const plan = this.bulkPlan(kind, connectionId)
    const id = connectionId ? `${BULK[kind]}:${connectionId}` : BULK[kind]
    const answer = (result: ActionResult): Executed => ({
      title,
      target: 'positions',
      mode: this.mode,
      result,
    })
    if (plan.length === 0) return answer({ ok: false, headline: 'Not sent', detail: BULK_NOTHING[kind] })
    const frozen = checkBulkTerms(plan, unsealTerms(id, terms) ?? undefined)
    if (!frozen) {
      const { card, open } = this.bulkCard(kind, connectionId)
      return open
        ? { ...answer({ ok: false, headline: 'Order changed' }), changed: { card, actionId: open } }
        : answer({ ok: false, headline: 'Not sent', detail: 'The set of positions changed' })
    }
    // Every member checked before the first is sent: a refusal sends nothing at all.
    const refused = this.preflight(
      frozen.map(({ position, action }) => ({ kind: 'venue', connectionId: position.connectionId, action })),
    )
    if (refused)
      return answer({ ok: false, headline: 'Not sent', detail: refused.join(' · '), lines: refused })
    const failed: string[] = []
    // The run's id, shared by its parent record and every member's own.
    const run = randomUUID()
    for (const { position, action } of frozen) {
      const { result } = await this.runVenueAction(
        position.connectionId,
        action,
        { bulk: kind, run },
        { result: false },
      )
      // A part-filled member is not done: it counts against the run, with what it filled.
      if (!result.ok || result.outcome === 'partial')
        failed.push(
          `${position.symbol} ${position.side}: ${result.outcome === 'partial' ? 'partly filled' : (result.detail ?? result.headline)}`,
        )
    }
    const done = frozen.length - failed.length
    const word = kind === 'close' ? 'positions' : 'stops'
    const result: ActionResult =
      failed.length === 0
        ? { ok: true, headline: `${BULK_DONE[kind]} ${done} position${done === 1 ? '' : 's'}`, lines: [] }
        : done === 0
          ? { ok: false, outcome: 'rejected', headline: 'Not done', lines: failed.slice(0, 2) }
          : {
              ok: false,
              outcome: 'partial',
              headline:
                kind === 'close'
                  ? `Closed ${done} of ${frozen.length} positions`
                  : `Added ${done} of ${frozen.length} ${word}`,
              lines: [`${failed.length} failed ${GLYPH.dot} see Activity`, failed[0] ?? ''],
            }
    // One parent record for the whole run; each member's own record says it belongs to it.
    const record = await this.log({
      userId: this.userId,
      mode: this.mode,
      kind: 'bulk',
      status: failed.length === 0 ? 'done' : done === 0 ? 'failed' : 'partial',
      summary: `${title}: ${result.headline}`,
      detail: {
        bulk: kind,
        run,
        members: frozen.map(({ position: p }) => `${p.symbol} ${p.side}`),
        failed,
        lines: result.lines ?? [],
      },
    }).catch(() => undefined)
    hub.publishActivity(this.userId)
    return { ...answer(result), ...(record ? { record } : { unsaved: true }) }
  }

  /**
   * The Result's words for an action that went through (final spec, "Result,
   * per outcome"): what was done, then only what is proven. The filled
   * quantity comes from the venue's own answer; the remaining size and the
   * liquidation change only from a read taken after sending (waited for a
   * moment). Without that read, the Result says the update is pending and
   * never guesses a number. Sets the result's headline, lines and outcome.
   */
  private async resultWords(
    result: ActionResult,
    connectionId: string,
    action: VenueAction,
    before: Position,
    watch: VenueWatch,
    sentAt: number,
  ): Promise<void> {
    // A fresh read of the position, and the order's own fills (its exact P/L and fee), each
    // given the same short wait.
    const [, fills] = await Promise.all([
      Promise.race([
        watch.refresh().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, LENS.resultWaitMs)),
      ]),
      this.ownFills(connectionId, result.venueRef, result.filled, LENS.resultWaitMs),
    ])
    const snapshot = this.snapshots.get(connectionId)
    // Only positions the venue reported after the send prove anything (a price tick re-stamps old ones).
    const candidate = snapshot?.positions.find(
      (p) => p.instrument === before.instrument && p.side === before.side,
    )
    const observedAt = candidate?.positionReadAt ?? snapshot?.positionsAt
    const fresh = observedAt !== undefined && observedAt > sentAt
    const after = fresh ? candidate : undefined
    const name = `${before.symbol} ${before.side}`
    const account = this.accountName(connectionId)
    const unit = (qty: number) => `${showQty(before, qty)} ${before.symbol}`
    const from = before.liquidationDistancePct
    const to = after?.liquidationDistancePct
    const liq =
      after && from !== null && to !== null && to !== undefined && Math.abs(to - from) >= 0.1
        ? `Liq ${from.toFixed(1)}% to ${to.toFixed(1)}% away`
        : ''
    switch (action.kind) {
      case 'close': {
        const all = action.percent >= 100
        const asked = action.size ?? venueSize(before, before.size)
        const at = result.detail ? ` ${result.detail}` : ''
        const remaining = !fresh ? null : after ? `${unit(after.size)} left` : 'Position closed'
        // Round 3: did it work, at what price and for how much, what it made or lost, what's left.
        if (result.filled !== undefined && result.avgPrice !== undefined) {
          const filledQty = result.filled
          const price = result.avgPrice
          const money = closedMoney(fills, filledQty, price, before)
          const value = formatUsd(filledQty * price)
          const pnlLine = money.afterFees
            ? `P/L ${signedUsd(money.pnl)} after fees`
            : `Est. P/L ${estPnl(money.pnl)} before fees`
          result.pnlUsd = money.pnl
          result.pnlAfterFees = money.afterFees
          if (result.outcome === 'partial') {
            // Only part filled: its money, and what's still open of the order and the position.
            result.headline = 'Order partly filled'
            result.lines = [
              fitFirst([
                `${exactQty(filledQty)} of ${unit(asked)} at $${formatUsdPrice(price)} ${GLYPH.dot} ${value}`,
                `${exactQty(filledQty)} of ${unit(asked)} ${GLYPH.dot} ${value}`,
              ]),
              pnlLine,
              remaining ?? 'Check Activity for final size',
            ]
            return
          }
          result.headline = all ? `Closed all of ${name}` : `Closed ${action.percent}% of ${name}`
          result.lines = [
            fitFirst([
              `${exactQty(filledQty)} ${before.symbol} at $${formatUsdPrice(price)} ${GLYPH.dot} ${value}`,
              `${exactQty(filledQty)} ${before.symbol} ${GLYPH.dot} ${value}`,
            ]),
            pnlLine,
            ...(remaining === null ? [] : [remaining]),
          ]
          if (remaining === null) result.outcome = 'accepted'
          return
        }
        // The filled quantity only as the venue reported it: never assumed from what was asked.
        const filled = result.filled
        if (filled === undefined) {
          result.outcome = remaining === null ? 'accepted' : result.outcome
          result.headline =
            remaining === null
              ? 'Order accepted'
              : all
                ? `Closed ${name} position`
                : `Closed ${action.percent}% of ${name}`
          result.lines = [
            `Close ${unit(asked)} sent at market`,
            remaining ?? `${before.symbol} position update pending`,
            ...(remaining === null ? ['Check Activity for final size'] : []),
          ]
          return
        }
        if (result.outcome === 'partial') {
          result.headline = 'Order partly filled'
          result.lines = [
            `${unit(filled).replace(` ${before.symbol}`, '')} of ${unit(asked)} filled${at}`,
            remaining ?? 'Check Activity for final size',
          ]
          return
        }
        result.headline = all ? `Closed ${name} position` : `Closed ${action.percent}% of ${name}`
        const done = `${unit(filled)} ${before.side === 'short' ? 'bought' : 'sold'} to close${at}`
        if (remaining === null) {
          result.outcome = 'accepted'
          result.headline = 'Order accepted'
          result.lines = [done, `${before.symbol} position update pending`, 'Check Activity for final size']
          return
        }
        result.lines = [done, remaining]
        return
      }
      case 'stop':
      case 'target': {
        const word = action.kind === 'stop' ? 'stop' : 'target'
        const price = action.price ?? (action.kind === 'stop' ? after?.stopPrice : after?.takeProfitPrice)
        const size = action.size ?? venueSize(before, before.size)
        result.headline = price ? `${name} ${word} set at ${showPrice(price)}` : `${name} ${word} set`
        const all = `All ${unit(size)} ${GLYPH.dot} ~${formatUsd(size * before.markPrice)}`
        const withWhere = `${all} ${GLYPH.dot} ${account}`
        result.lines = [
          lensSafe(withWhere).length <= 40 ? withWhere : all,
          price ? `If hit: ${pnlWords(hitPnl(before, price, size))}` : liq || account,
        ]
        return
      }
      case 'clearStop':
      case 'clearTarget': {
        const word = action.kind === 'clearStop' ? 'stop' : 'target'
        if (!/cleared/i.test(result.headline)) return
        result.headline = `${name} ${word} removed`
        result.lines = [`Whole position has no ${word}`, account]
        return
      }
      case 'margin': {
        const amount = `$${Math.abs(action.deltaUsd)}`
        result.headline =
          action.deltaUsd > 0 ? `Added ${amount} margin to ${name}` : `Removed ${amount} margin from ${name}`
        result.lines = [liq || 'Isolated position', account]
        return
      }
      case 'leverage':
        result.headline = after
          ? `${name}: ${Math.round(before.leverage)}x to ${Math.round(after.leverage)}x`
          : `${name}: ${Math.round(before.leverage)}x to ${action.leverage}x requested`
        if (!after) result.outcome = 'accepted'
        result.lines = [liq || (after ? '' : 'Leverage update pending'), account].filter(Boolean)
        return
    }
  }

  private async executePrediction(
    connectionId: string,
    reviewed: PredictionAction,
    extra: Record<string, unknown> = {},
    /** A lens tap: the terms its review showed. The holding must still be the reviewed one. */
    tap?: { terms?: string; actionId: string },
  ): Promise<Executed> {
    const entry = this.watches.get(connectionId)
    const holding = this.snapshots.get(connectionId)?.predictions?.find((p) => p.tokenId === reviewed.tokenId)
    if (!entry?.watch || !holding) {
      return {
        title: 'bet',
        target: 'bet',
        result: { ok: false, headline: 'Not sent', detail: 'That bet is gone: it may have been sold' },
      }
    }
    const { conn, watch } = entry
    // Exactly the reviewed shares, or a new review when the holding changed.
    const action = tap
      ? checkBetTerms(holding, reviewed, unsealTerms(tap.actionId, tap.terms) ?? undefined)
      : betStillReviewed(holding, reviewed)
        ? concreteBet(holding, reviewed)
        : null
    if (!action) {
      const card = predictionCard(
        holding,
        undefined,
        this.prefs.settings.presets,
        this.accountName(holding.connectionId),
      )
      const still = tap && card.actions.some((a) => a.id === tap.actionId)
      return still && tap
        ? {
            title: 'bet',
            target: 'bet',
            mode: conn.mode,
            result: { ok: false, headline: 'Order changed' },
            changed: { card, actionId: tap.actionId },
          }
        : {
            title: 'bet',
            target: 'bet',
            mode: conn.mode,
            result: { ok: false, headline: 'Not sent', detail: 'The holding changed: review it again' },
          }
    }
    const blocked = this.refusal(conn.id, 'bet', riskUsd({ kind: 'prediction', connectionId, action }))
    if (blocked) {
      return {
        title: walletName(conn),
        result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] },
      }
    }
    const trade = watch.executePrediction
    if (!trade)
      return {
        title: walletName(conn),
        target: 'bet',
        mode: conn.mode,
        result: {
          ok: false,
          headline: conn.mode === 'test' ? 'Testnet is read-only here' : 'This connection is read-only',
          detail: conn.mode === 'test' ? 'Switch to Live to trade' : 'Turn on trading on the website',
        },
      }
    return this.sendMoney({
      conn,
      title: walletName(conn),
      target: 'bet',
      kind: action.kind,
      label: `${action.kind === 'sell' ? 'Sell' : 'Buy'} ${holding.outcome}`,
      instrument: action.tokenId,
      detail: { action, market: holding.title, ...extra },
      receipt: holding.title,
      send: () => trade(action, holding).then((r) => this.remembered(connectionId, r)),
      after: async (result) => {
        if (result.ok) {
          this.ownPredictionTrades.push({
            connectionId,
            tokenId: action.tokenId,
            side: action.kind,
            at: Date.now(),
          })
          if (this.ownPredictionTrades.length > OWN_ORDERS_KEPT) this.ownPredictionTrades.shift()
        }
        void watch.refresh()
        return undefined
      },
    })
  }

  // ── Website trades ─────────────────────────────────────────────────────

  /**
   * The website asks for a trade: checked against live state and worded the
   * way the lens words it, then held for its confirm. Nothing runs yet.
   */
  async prepareTrade(
    req: TradeRequest,
  ): Promise<{ ok: true; ticket: TicketView } | { ok: false; receipt: TradeReceipt }> {
    const refused = (title: string, lines: string[]) => ({
      ok: false as const,
      receipt: { ok: false, title, headline: lines[0] ?? 'Couldn’t do that', detail: lines[1] },
    })
    if (this.readOnly) return refused('Sōba demo', ['The demo is read-only', 'Link your own to trade'])
    const release = this.retain()
    try {
      await this.syncing
      await this.settle(LIVE.firstReadWaitMs)
      const entry = this.watches.get(req.connectionId)
      if (!entry)
        return refused('Sōba', ['That app isn’t in this view', 'Switch Mainnet / Testnet, or reconnect it'])
      const title = walletName(entry.conn)
      const worded = await this.wordRequest(req)
      if ('refusal' in worded) return refused(title, worded.refusal)
      const blocked =
        this.money.busy(entry.conn.id, this.coinOf(worded.order)) ??
        this.refusal(entry.conn.id, actionForOrder(worded.order), riskUsd(worded.order), 'web')
      if (blocked) return refused(title, [...blocked])
      const { id, expiresAt } = this.tickets.hold(worded.order)
      return {
        ok: true,
        ticket: {
          id,
          title,
          mode: entry.conn.mode,
          label: worded.label,
          readBack: worded.confirm.map((line) => line.text),
          expiresAt,
        },
      }
    } finally {
      release()
    }
  }

  /**
   * Sends a restart cut off (still Sending or Unknown in Activity): once the
   * account is read, each is checked against it as if it had just gone
   * Unknown, and the user hears how it ended (`money/reconcile.ts`).
   */
  async recheckSends(rows: CutOffSend[]): Promise<void> {
    const release = this.hold()
    try {
      await this.syncing
      await this.settle(LIVE.firstReadWaitMs)
      await Promise.all(
        rows.map((row) => {
          const d = row.detail
          const clientRef = String(d.clientRef)
          const coin = typeof d.instrument === 'string' ? d.instrument : undefined
          const before = typeof d.before === 'number' ? d.before : undefined
          const sent = typeof d.sent === 'number' ? d.sent : undefined
          const job: MoneyJob = {
            conn: { id: row.connectionId, venue: row.venue, mode: row.mode },
            app: VENUES[row.venue].name,
            kind: row.kind,
            label: typeof d.label === 'string' ? d.label : row.summary,
            instrument: coin,
            clientRef,
            evidence:
              coin && before !== undefined
                ? this.orderEvidence(row.connectionId, coin, clientRef, before, sent)
                : undefined,
          }
          const sentAt = typeof d.sentAt === 'number' ? d.sentAt : row.createdAt.getTime()
          return this.money.recheck(job, row.id, sentAt).catch(() => undefined)
        }),
      )
    } finally {
      release()
    }
  }

  /** Read one login again now (after the website did something there, like a claim). */
  async refreshConnection(connectionId: string): Promise<boolean> {
    const watch = this.watches.get(connectionId)?.watch
    if (!watch) return false
    await watch.refresh()
    return true
  }

  /**
   * Where to send a coin to fund one login: the exchange's own deposit address
   * for this account (Mainnet; Testnet money comes from the exchange's demo).
   */
  async depositAddress(
    connectionId: string,
    coin: string,
    network?: string,
  ): Promise<{ address: string; tag?: string; network?: string } | { error: string }> {
    const entry = this.watches.get(connectionId)
    if (!entry?.watch?.depositAddress) return { error: 'This app has no deposit address in Sōba' }
    if (entry.conn.mode !== 'live') return { error: 'Testnet money comes from the exchange’s demo' }
    return entry.watch.depositAddress(coin, network)
  }

  /**
   * The website's confirm: runs the held ticket once, through the same path as
   * a tap on the lens. Asked tickets (Ask Sōba) can also be an alert or one of
   * the lens's own actions (a wallet send, a call copy, mute).
   */
  async confirmTrade(id: string, timeZone?: string, from?: 'telegram'): Promise<TradeReceipt> {
    if (this.readOnly) {
      return {
        ok: false,
        title: 'Sōba demo',
        headline: 'The demo is read-only',
        detail: 'Link your own to trade',
      }
    }
    const held = this.tickets.take(id)
    const ticket = held?.ticket
    if (!ticket) return { ok: false, title: 'Sōba', headline: 'That one expired', detail: 'Check it again' }
    const release = this.retain()
    try {
      await this.syncing
      // `via` is the policy surface (an Ask read-back is the website's or voice's, wherever it was
      // confirmed); `from` only names where the tap came from, for Activity and Just happened.
      const extra = {
        ...(held.heard ? { via: 'ask', heard: held.heard } : { via: 'web' }),
        ...(from ? { from } : {}),
      }
      if (
        ticket.kind === 'alert' ||
        ticket.kind === 'shortcut' ||
        ticket.kind === 'rule' ||
        ticket.kind === 'ruleSwitch'
      ) {
        const { result, title } =
          ticket.kind === 'alert'
            ? { title: 'Alerts', result: await this.setSpokenAlert(ticket) }
            : ticket.kind === 'shortcut'
              ? await this.execute(ticket.actionId, timeZone)
              : await this.saveSpokenRule(ticket)
        return { ok: result.ok, title, headline: result.headline, detail: result.detail }
      }
      const executed = await this.runOrder(ticket, extra)
      const { result } = executed
      return {
        ok: result.ok,
        title: executed.title,
        headline: result.headline,
        detail: result.detail,
        state: executed.state ?? stateOf(result),
        ...(executed.record ? { record: executed.record } : {}),
        about: {
          connectionId: ticket.connectionId,
          symbol: this.coinOf(ticket),
          ...(result.resting && result.venueRef ? { orderId: result.venueRef } : {}),
        },
      }
    } finally {
      release()
    }
  }

  /**
   * Ask Sōba on the website: the same reader and the same checks as the
   * glasses' voice. Questions come back as an answer; trades, alerts and lens
   * actions as a held ticket with the lens's read-back, confirmed separately.
   */
  /** The words that help speech-to-text hear this user's coins and apps (Ask Sōba's mic). */
  askKeyterms(firstName: string): string[] {
    const sink: GlassesSink = {
      ...PREVIEW,
      deckUser: () => ({ firstName, email: '', linkedSince: new Date() }),
    }
    return this.voiceWorld(sink).keyterms
  }

  async ask(text: string, firstName: string): Promise<AskReply> {
    if (!intentAvailable())
      return { kind: 'refuse', lines: ['Ask isn’t set up on this server', 'It needs the OpenAI key'] }
    const release = this.retain()
    try {
      await this.syncing
      await this.settle(LIVE.firstReadWaitMs)
      const sink: GlassesSink = {
        ...PREVIEW,
        deckUser: () => ({ firstName, email: '', linkedSince: new Date() }),
      }
      const world = this.voiceWorld(sink)
      // A phrase one of their shortcuts listens for works typed into Ask too.
      const phrase = this.phraseOutcome(text)
      const read = phrase
        ? null
        : (await Promise.all([readIntent(text, world.snapshot, 'ask'), coins.ready().catch(() => {})]))[0]
      if (read && !read.ok) return { kind: 'refuse', lines: [read.reason] }
      const outcome =
        phrase ??
        (await this.refineVoice(
          resolveIntent(
            (read as { ok: true; intent: Intent }).intent,
            world,
            (symbol) => coins.quote(symbol).price,
            text,
          ),
        ))
      switch (outcome.kind) {
        case 'answer':
          return {
            kind: 'answer',
            lines: outcome.lines,
            ...(outcome.topic ? { topic: outcome.topic } : {}),
            ...(outcome.connectionId ? { connectionId: outcome.connectionId } : {}),
            ...(outcome.help ? { help: outcome.help } : {}),
          }
        case 'refuse':
          return { kind: 'refuse', lines: outcome.lines }
        case 'findBet':
          return { kind: 'refuse', lines: ['Couldn’t find that bet', 'Say a few words from its title'] }
        case 'price': {
          const { price, change24h } = coins.quote(outcome.symbol)
          if (price === null)
            return {
              kind: 'refuse',
              lines: [`No price for ${outcome.symbol}`, 'Sōba reads Hyperliquid prices'],
            }
          const change = change24h === null ? 'Hyperliquid mid' : `${signedPct(change24h * 100)} today`
          return { kind: 'answer', lines: [`${outcome.symbol} ${formatUsdPrice(price)}`, change] }
        }
        case 'ticket': {
          const { id, expiresAt } = this.tickets.hold(outcome.ticket, {
            heard: text,
            ttlMs: VOICE.ticketTtlMs,
          })
          return {
            kind: 'ticket',
            ticket: {
              id,
              title: outcome.title,
              mode: outcome.mode ?? this.mode,
              label: outcome.label,
              readBack: outcome.confirm.map((line) => line.text),
              expiresAt,
            },
          }
        }
        // Said from live state in refineVoice; one that reaches here wasn't.
        default:
          return { kind: 'refuse', lines: ['Didn’t get that', 'Try again in a moment'] }
      }
    } finally {
      release()
    }
  }

  /**
   * A bet named in words ("bet $10 on yes for the Fed cut"): a watched market,
   * or Polymarket's best match for the words; then the market and side they
   * said; then the same review the website gets (priced from the order book).
   */
  private async findBet(find: Extract<VoiceOutcome, { kind: 'findBet' }>): Promise<VoiceOutcome> {
    const notFound: VoiceOutcome = {
      kind: 'refuse',
      lines: ['Couldn’t find that bet', 'Say a few words from its title'],
    }
    let event: BetEvent | null = null
    if (find.watched) {
      event = (await betMarketOf(find.watched.slug, find.watched.tokenId).catch(() => null))?.event ?? null
    } else if (find.search) {
      const found = await listBets({ view: 'trending', q: find.search }).catch(() => null)
      if (found === null)
        return { kind: 'refuse', lines: ['Couldn’t reach Polymarket', 'Try again in a moment'] }
      event = pickSpokenEvent(found, find.search)
    }
    if (!event) return notFound
    const picked = pickSpokenBet(event, find.outcome, find.search ?? '', find.watched?.tokenId)
    if (!picked) return notFound
    const worded = await this.wordRequest({
      kind: 'placeBet',
      connectionId: find.connectionId,
      slug: event.slug,
      tokenId: picked.tokenId,
      usd: find.usd,
    })
    if ('refusal' in worded) return { kind: 'refuse', lines: worded.refusal }
    const blocked = this.refusal(find.connectionId, actionForOrder(worded.order), riskUsd(worded.order))
    if (blocked) return { kind: 'refuse', lines: blocked }
    return {
      kind: 'ticket',
      ticket: worded.order,
      title: 'Polymarket',
      target: 'bet',
      mode: 'live',
      label: worded.label,
      confirm: worded.confirm,
    }
  }

  /**
   * "How much can I trade on Bybit", "is Binance ready": what's free
   * where the app trades, or where the money is and the fix, in readiness's
   * own words. Without an app, what's free across the trading apps.
   */
  private moneyAnswer(connectionId: string | null): VoiceOutcome {
    const answer = (lines: string[], id?: string): VoiceOutcome => ({
      kind: 'answer',
      topic: 'money',
      lines,
      ...(id ? { connectionId: id } : {}),
    })
    const portfolio = this.portfolio()
    if (!portfolio.connections.length) return answer(['No apps connected yet', 'Connect one on the website'])
    /** Why this app can't do its main job now (the graph's words), whatever money it has. */
    const blocked = (id: string, venue: VenueId) => {
      const main = (['open', 'bet', 'swap'] as const).find((a) => PROVIDER[venue].actions.includes(a))
      const decision = main ? this.can(id, main, 'voice') : null
      return decision && !decision.allowed ? decision.condition.copy : null
    }
    if (connectionId) {
      const view = this.fundView(connectionId)
      if (!view) return { kind: 'refuse', lines: ['That app isn’t in this view', 'Switch Real / Demo first'] }
      const r = view.readiness
      const stop = blocked(connectionId, view.venue as VenueId)
      if (stop && view.free !== null)
        return answer([`${formatUsd(r.freeUsd)} on ${view.app}`, stop], connectionId)
      if (stop) return answer([`${formatUsd(view.totalUsd ?? 0)} on ${view.app}`, stop], connectionId)
      if (r.state === 'checking')
        return answer([`Still reading ${view.app}`, 'Ask again in a moment'], connectionId)
      if (r.state !== 'ready')
        return answer([r.copy, r.fixCopy ?? view.routes[0]?.title ?? 'Add money'], connectionId)
      const total = view.totalUsd === null ? '' : `, ${formatUsd(view.totalUsd)} total`
      if (view.free === null)
        return answer(
          [`${formatUsd(view.totalUsd ?? 0)} on ${view.app}`, 'Spends the coin you pick'],
          connectionId,
        )
      return answer([`${formatUsd(r.freeUsd)} free on ${view.app}`, `Ready to trade${total}`], connectionId)
    }
    const views = portfolio.connections
      .map((c) => this.fundView(c.connectionId))
      .filter((v): v is FundView => v !== null && v.free !== null)
      .map((v) => ({ ...v, stop: blocked(v.connectionId, v.venue as VenueId) }))
    if (!views.length) return answer(['No trading apps connected', 'Wallets spend the coin you pick'])
    // Only money an app can trade with now counts as free to trade.
    const free = views.reduce(
      (sum, v) => sum + (v.readiness.state === 'ready' && !v.stop ? v.readiness.freeUsd : 0),
      0,
    )
    const off = views.find((v) => v.stop !== null) ?? views.find((v) => v.readiness.short !== null)
    const where = views.length === 1 ? `on ${views[0]?.app}` : `on ${views.length} apps`
    return answer([
      `${formatUsd(free)} free to trade ${where}`,
      off?.stop ?? (off ? `${off.app}: ${off.readiness.short}` : 'All ready to trade'),
    ])
  }

  /**
   * "Add money to Bybit", "top up demo": the first way Add money
   * lists for that app, as a review to tap (a demo top-up, a move from
   * Funding or spot), or in words when it's the user's own step (a deposit,
   * a faucet), with Add money one tap away on the website and Telegram.
   */
  private async addMoneyOutcome(connectionId: string): Promise<VoiceOutcome> {
    const view = this.fundView(connectionId)
    if (!view) return { kind: 'refuse', lines: ['That app isn’t in this view', 'Switch Real / Demo first'] }
    const route = view.routes[0]
    if (!route) return { kind: 'refuse', lines: [`No way to add money to ${view.app} here`] }
    const request: TradeRequest | null =
      route.kind === 'top-up'
        ? { kind: 'topUp', connectionId }
        : route.kind === 'move-funding'
          ? { kind: 'fundMove', connectionId, coin: route.coin, amountUsd: route.amountUsd }
          : route.kind === 'move-spot'
            ? { kind: 'transfer', connectionId, to: 'perps', amountUsd: route.amountUsd }
            : null
    if (!request) {
      // "On Binance Demo" is a button's title; said, it's where to go. A deposit's address isn't
      // something to read out: it's on the website's Add money and in Telegram's.
      const title = route.kind === 'at-app' ? route.title.replace(/^On /, 'Add it on ') : route.title
      const next = route.kind === 'deposit' ? 'Its address is on the website and in Telegram' : route.detail
      return { kind: 'answer', topic: 'money', connectionId, lines: [title, next] }
    }
    const worded = await this.wordRequest(request)
    if ('refusal' in worded) return { kind: 'refuse', lines: worded.refusal }
    const blocked = this.refusal(connectionId, actionForOrder(worded.order), 0, 'voice')
    if (blocked) return { kind: 'refuse', lines: blocked }
    return {
      kind: 'ticket',
      ticket: worded.order,
      title: view.app,
      mode: view.world === 'Real' ? 'live' : 'test',
      label: worded.label,
      confirm: worded.confirm,
    }
  }

  /**
   * A spoken swap is worded again here, like the website's, with the venue's
   * own price and what the account holds now (Hyperliquid Testnet has prices
   * of its own), so the read-back is what will happen.
   */
  async refineVoice(outcome: VoiceOutcome): Promise<VoiceOutcome> {
    if (outcome.kind === 'findBet') return this.findBet(outcome)
    if (outcome.kind === 'today') {
      const portfolio = this.portfolio()
      return { kind: 'answer', topic: 'today', lines: dayLines(await this.dayNow(portfolio), portfolio) }
    }
    if (outcome.kind === 'money') return this.moneyAnswer(outcome.connectionId)
    if (outcome.kind === 'addMoney') return this.addMoneyOutcome(outcome.connectionId)
    if (outcome.kind === 'pause') {
      const until = await this.mute(outcome.on)
      return {
        kind: 'answer',
        topic: 'pause',
        lines: until
          ? [`Alerts paused for ${Math.round(ALERTS.muteMs / 60_000)} min`, 'Say “alerts back on” to end it']
          : ['Alerts are back on', 'New ones show as they come'],
      }
    }
    if (outcome.kind === 'ticket' && outcome.ticket.kind === 'open' && outcome.ticket.order.protectPct) {
      // A spoken open's stop and target are priced here, on its own network (Testnet has its own
      // prices), and printed as they're sent: the read-back's prices are the prices that run.
      const { connectionId, order } = outcome.ticket
      const { stop, target } = outcome.ticket.order.protectPct
      const conn = this.watches.get(connectionId)?.conn
      const mark = await this.markOf(connectionId, order.symbol)
      if (!conn || mark === null) return { kind: 'refuse', lines: [`${order.symbol} has no price here now`] }
      const up = order.side === 'long' ? 1 : -1
      const priced: OpenOrder = {
        ...order,
        stop: stop === null ? null : reviewPrice(mark * (1 - (up * stop) / 100)),
        takeProfit: target === null ? null : reviewPrice(mark * (1 + (up * target) / 100)),
      }
      const words = openWords(priced, {
        mark,
        venue: conn.venue,
        mode: conn.mode,
        account: this.accountName(conn.id),
        held: this.heldSide(conn.id, order.symbol),
      })
      return {
        ...outcome,
        ticket: { ...outcome.ticket, order: priced },
        label: words.label,
        confirm: words.confirm,
      }
    }
    if (outcome.kind !== 'ticket' || outcome.ticket.kind !== 'swap') return outcome
    const { connectionId, order } = outcome.ticket
    const worded = await this.wordRequest({ kind: 'swap', connectionId, ...order })
    if ('refusal' in worded) return { kind: 'refuse', lines: worded.refusal }
    const blocked = this.refusal(connectionId, actionForOrder(worded.order), riskUsd(worded.order))
    if (blocked) return { kind: 'refuse', lines: blocked }
    return { ...outcome, ticket: worded.order, label: worded.label, confirm: worded.confirm }
  }

  private runOrder(order: TradeOrder, extra: Record<string, unknown>): Promise<Executed> {
    const conn = this.watches.get(order.connectionId)?.conn
    const busy = this.money.busy(order.connectionId, this.coinOf(order))
    if (busy)
      return Promise.resolve({
        title: conn ? walletName(conn) : 'Sōba',
        result: { ok: false, headline: busy[0] ?? '', detail: busy[1] },
      })
    const surface: Surface =
      extra.via === 'telegram'
        ? 'telegram'
        : extra.via === 'web'
          ? 'web'
          : extra.via === 'ask'
            ? 'voice'
            : 'lens'
    const decision = availability(
      conn?.venue ?? 'hyperliquid',
      networkOf(conn?.mode ?? this.mode),
      actionForOrder(order),
      this.login(order.connectionId),
      surface,
      extra.via === 'telegram' && extra.shortcut ? 'confirm' : 'initiate',
    )
    if (!decision.allowed)
      return Promise.resolve({
        title: conn ? walletName(conn) : 'Sōba',
        result: {
          ok: false,
          headline: decision.condition.copy,
          detail: decision.condition.fixCopy ?? undefined,
        },
      })
    return this.dispatchOrder(order, extra)
  }

  private dispatchOrder(order: TradeOrder, extra: Record<string, unknown>): Promise<Executed> {
    switch (order.kind) {
      case 'venue':
        return this.runVenueAction(order.connectionId, order.action, extra)
      case 'prediction':
        return this.executePrediction(order.connectionId, order.action, extra)
      case 'bet':
        return this.runBet(order.connectionId, order.order, extra)
      case 'earn':
        return this.runEarn(order.connectionId, order.order, extra)
      case 'open':
        return this.runOpen(order.connectionId, order.order, extra)
      case 'cancel':
        return this.runCancel(order.connectionId, order.order, extra)
      case 'swap':
        return this.isWallet(order.connectionId)
          ? this.startWalletSwap(order.connectionId, order.order, extra)
          : this.runMove(order.connectionId, { kind: 'swap', order: order.order }, extra)
      case 'transfer':
        return this.runMove(order.connectionId, { kind: 'transfer', order: order.order }, extra)
      case 'fund':
        return this.fund(order.action, extra)
      case 'walletSend':
        return this.startWalletSend(order.connectionId, order.send, extra)
    }
  }

  private isWallet(connectionId: string): boolean {
    const conn = this.watches.get(connectionId)?.conn
    return Boolean(conn && VENUES[conn.venue].kind === 'wallet')
  }

  /**
   * A wallet job (a swap, a send to an address): ask the wallet and come
   * straight back with "Open Trust Wallet to approve", since approving can
   * take minutes on the phone. The answer lands later in Activity, Telegram
   * and as a card over the lens, like a glasses send. One at a time per wallet.
   */
  private async startWalletJob(
    connectionId: string,
    job: {
      kind: 'swap' | 'send' | 'earn'
      what: string
      prompts: number
      detail: Record<string, unknown>
      run: (conn: ConnectionRow) => Promise<SendOutcome>
    },
  ): Promise<Executed> {
    const conn = this.watches.get(connectionId)?.conn
    const title = conn ? walletName(conn) : 'Sōba'
    // The Sōba demo wallet has no app to approve in: Sōba signs it now, and it's "Sending".
    const server = conn ? isServerWallet(conn) : false
    if (!conn)
      return { title, result: { ok: false, headline: 'Not sent', detail: 'That wallet isn’t here any more' } }
    if (this.pendingSends.has(conn.id))
      return {
        title,
        result: {
          ok: false,
          headline: 'Not sent',
          detail: `One request already waits in ${title}`,
        },
      }
    this.pendingSends.set(conn.id, job.what)
    this.pushDeckNow()
    // One record from the start: Waiting now, its outcome written into the same event later.
    const record = await this.log({
      userId: this.userId,
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      kind: job.kind,
      status: 'pending',
      summary: server ? `Sending: ${job.what}` : `Waiting for wallet approval: ${job.what}`,
      detail: job.detail,
    }).catch(() => undefined)
    hub.publishActivity(this.userId)
    void (async () => {
      const outcome = await (walletSessionReady(conn).then((ready) =>
        ready
          ? job.run(conn)
          : { ok: false, headline: `${title} isn’t connected`, detail: 'Reconnect it on the website' },
      ) as Promise<SendOutcome>)
      this.pendingSends.delete(conn.id)
      const ended = {
        status: outcome.ok ? 'done' : 'failed',
        summary: outcome.ok ? outcome.headline : `${outcome.headline}: ${job.what}`,
        detail: { ...job.detail, venueRef: outcome.ref, url: outcome.url, note: outcome.detail },
      } as const
      // The outcome is only "Saved in Activity" when it really was written there.
      const saved = record
        ? await updateActivity(record, this.userId, ended)
            .then((ok) => (ok ? record : undefined))
            .catch(() => undefined)
        : await this.log({
            userId: this.userId,
            connectionId: conn.id,
            venue: conn.venue,
            mode: conn.mode,
            kind: job.kind,
            ...ended,
          }).catch(() => undefined)
      hub.publishActivity(this.userId)
      void telegramNotice(this.userId, 'receipt', {
        title,
        text: [outcome.headline, outcome.detail ?? '', outcome.url ?? ''].filter(Boolean),
      })
      // A wallet's answer arrives later, as its own Result over the lens.
      // Its own network, whatever the wearer is browsing by the time it lands.
      const card = resultCard({
        target: title,
        mode: conn.mode,
        status: outcome.ok ? 'Done' : 'Rejected',
        lines: [outcome.headline, outcome.detail ?? ''].filter(Boolean),
        ...(saved ? { record: saved } : { unsaved: true }),
      })
      for (const sink of this.looking()) sink.pushInterrupt(card)
      if (job.kind === 'earn' && outcome.ok && this.mode === conn.mode && this.watches.has(conn.id))
        this.resetEarn()
      void this.watches.get(conn.id)?.watch?.refresh()
      this.pushDeckNow()
    })()
    return {
      title,
      mode: conn.mode,
      result: {
        ok: true,
        pending: true,
        headline: server ? 'Sending from the demo wallet' : 'Waiting for wallet approval',
        lines: server
          ? ['Sōba signs it on the testnet', 'Status in Activity']
          : [
              job.prompts > 1 ? `Open ${title}: approve twice` : `Open ${title} to approve`,
              'Status in Activity',
            ],
      },
      ...(record ? { record } : { unsaved: true }),
    }
  }

  private startWalletSwap(
    connectionId: string,
    order: SwapOrder,
    extra: Record<string, unknown>,
  ): Promise<Executed> {
    const conn = this.watches.get(connectionId)?.conn
    const network = order.network ?? (conn ? walletSwapNetworks(conn)[0]?.key : undefined)
    const title = conn ? walletName(conn) : 'Sōba'
    if (!conn || !network)
      return Promise.resolve({ title, result: { ok: false, headline: 'This wallet can’t swap here' } })
    const off = walletSwapsOff(conn)
    if (off) return Promise.resolve({ title, result: { ok: false, headline: off[0] ?? '', detail: off[1] } })
    const spends = order.sell === walletQuoteCoin(conn)
    const blocked = this.refusal(connectionId, 'swap', spends ? order.amountUsd : 0)
    if (blocked)
      return Promise.resolve({ title, result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] } })
    const swap: WalletSwapOrder = { ...order, network }
    return this.startWalletJob(connectionId, {
      kind: 'swap',
      what: `${order.sell} to ${order.buy}`,
      // Selling a token may need its approval first: the wallet then asks twice.
      prompts: conn.venue === 'trust' && order.sell !== chainByKey(network)?.native ? 2 : 1,
      detail: { order: swap, ...extra },
      run: (c) => runWalletSwap(c, swap),
    })
  }

  private startWalletSend(
    connectionId: string,
    send: { network: string; asset: string; to: string; amount: number; valueUsd: number },
    extra: Record<string, unknown>,
  ): Promise<Executed> {
    const conn = this.watches.get(connectionId)?.conn
    const chain = conn?.venue === 'trust' ? (chainByKey(send.network) ?? null) : null
    const short = send.to.length > 14 ? `${send.to.slice(0, 6)}…${send.to.slice(-4)}` : send.to
    return this.startWalletJob(connectionId, {
      kind: 'send',
      what: `${Number(send.amount.toFixed(6))} ${send.asset} to ${short}`,
      prompts: 1,
      detail: {
        to: short,
        address: send.to,
        amount: send.amount,
        asset: send.asset,
        network: send.network,
        ...extra,
      },
      run: (c) =>
        runSend(c, { name: short, address: send.to, amount: send.amount, asset: send.asset }, chain),
    })
  }

  /**
   * Long and Short on a coin card: on the app here that can open trades and
   * lists the coin (Hyperliquid first), sized by the presets. Each carries the
   * other margin choices as swipe variants on the read-back.
   */
  /** The Polymarket account that bets from the lens (the first one here that can), or the one named. */
  private betConnection(from?: string): ConnectionRow | null {
    if (this.readOnly) return null
    return (
      [...this.watches.values()].find(
        ({ conn, watch }) =>
          conn.venue === 'polymarket' &&
          (from === undefined || conn.id === from) &&
          watch?.placeBet &&
          !this.refusal(conn.id, 'bet'),
      )?.conn ?? null
    )
  }

  /**
   * One Polymarket app's New bet picks, betting from that account: the watched
   * markets as cards it owns (so the Watchlist doesn't list them twice).
   */
  private betPicksFor(connectionId: string, into: Card[]): string[] {
    const cards = betWatchCards(this.watchlist, this.watchQuotes(), Date.now(), (item) => {
      const found = this.betMarkets.get(item.tokenId)
      return found ? this.betActions(found.event, found.market, false, connectionId) : []
    })
      .filter((c) => c.id.startsWith('watch:m:') && c.actions.length > 0)
      .map((c): Card => ({ ...c, id: `${c.id}@${connectionId}`, app: connectionId, mode: this.mode }))
    into.push(...cards)
    return cards.map((c) => c.id)
  }

  /** Bet Yes and Bet No on a market, each sized by the bet preset and its neighbours. */
  private betActions(event: BetEvent, market: BetMarket, named = false, from?: string): CardAction[] {
    const conn = this.betConnection(from)
    if (!conn || !market.acceptingOrders) return []
    const spread = presetSpread(PRESET_CHOICES.buyMoreUsd, this.prefs.settings.presets.buyMoreUsd)
    const account = this.accountName(conn.id)
    return market.outcomes
      .slice(0, 2)
      .filter((outcome) => (outcome.buy ?? outcome.price) > 0 && (outcome.buy ?? outcome.price) < 1)
      .map((outcome) =>
        withVariants(
          spread,
          (usd) => betAction({ connectionId: conn.id, event, market, outcome, usd, account, named }),
          'amount',
        ),
      )
  }

  /** Each watched market's event and both outcomes (a shared, briefly cached read per event). */
  private async readBetMarkets(): Promise<void> {
    const markets = this.watchlist.filter(
      (i): i is Extract<WatchItem, { kind: 'market' }> => i.kind === 'market',
    )
    const found = await Promise.all(
      markets.map(async (item) => {
        const slug = /\/event\/([^/?#]+)/.exec(item.url)?.[1]
        const hit = slug ? await betMarketOf(slug, item.tokenId).catch(() => null) : null
        return hit ? ([item.tokenId, hit] as const) : null
      }),
    )
    this.betMarkets = new Map(found.filter((f) => f !== null))
    this.scheduleDeckPush()
  }

  /** The Trending bets card from the last read; a read older than a few minutes starts a new one. */
  private trendingCard(): Card | null {
    const stale = !this.trending || Date.now() - this.trending.at > TRENDING_LENS_MS
    if (stale && !this.trendingReading) {
      this.trendingReading = true
      void listBets({ view: 'trending' })
        .then((events) => {
          this.trending = { at: Date.now(), events }
          this.scheduleDeckPush()
        })
        .catch(() => {})
        .finally(() => {
          this.trendingReading = false
        })
    }
    if (!this.trending) return null
    return trendingBetsCard(this.trending.events, (event, market) => this.betActions(event, market, true))
  }

  /**
   * A lens tap on Bet Yes / Bet No: the market must still take orders and cost
   * about what the review said (the sealed price); otherwise a fresh review.
   */
  private async executeLensBet(
    tap: { connectionId: string; tokenId: string; usd: number },
    actionId: string,
    terms: string | undefined,
  ): Promise<Executed> {
    const review = readBetReview(unsealTerms(actionId, terms))
    if (!review)
      return {
        title: 'bet',
        target: 'bet',
        result: { ok: false, headline: 'Not sent', detail: 'Review it again' },
      }
    const found = await betMarketOf(review.slug, tap.tokenId).catch(() => undefined)
    if (found === undefined)
      return { title: 'bet', target: 'bet', result: { ok: false, headline: 'Couldn’t reach Polymarket' } }
    if (!found) return { title: 'bet', target: 'bet', result: { ok: false, headline: 'That market is gone' } }
    const { event, market } = found
    const refused = betRefusal(market)
    if (refused)
      return {
        title: 'bet',
        target: 'bet',
        result: { ok: false, headline: refused[0] ?? '', detail: refused[1] },
      }
    const outcome = market.outcomes.find((o) => o.tokenId === tap.tokenId)!
    const now = outcome.buy ?? outcome.price
    if (betPriceMoved(review.price, now)) {
      const conn = this.watches.get(tap.connectionId)?.conn
      const action = conn
        ? betAction({
            connectionId: conn.id,
            event,
            market,
            outcome,
            usd: tap.usd,
            account: this.accountName(conn.id),
          })
        : null
      return {
        title: 'bet',
        target: 'bet',
        mode: 'live',
        result: { ok: false, headline: 'Price moved' },
        ...(action
          ? {
              changed: {
                card: {
                  id: `bet-${tap.tokenId}`,
                  kind: 'notice',
                  title: 'Polymarket',
                  target: 'bet',
                  mode: 'live',
                  body: action.confirm,
                  actions: [action],
                },
                actionId,
              },
            }
          : {}),
      }
    }
    return this.runBet(
      tap.connectionId,
      {
        slug: event.slug,
        question: betName(event, market),
        outcome: outcome.name,
        tokenId: outcome.tokenId,
        usd: tap.usd,
        tick: market.tick,
        minShares: market.minShares,
        negRisk: market.negRisk,
        worstPrice: review.price,
      },
      { via: 'lens' },
    )
  }

  /** Long and Short on a coin, on the app given (the one already holding it) when it can open, else the best one. */
  private openActions(symbol: string, price: number, prefer?: string): CardAction[] {
    if (this.readOnly || !(price > 0)) return []
    const target = [...this.watches.values()]
      .filter(
        ({ conn, watch }) =>
          PROVIDER[conn.venue].actions.includes('open') && watch?.lists?.(symbol) !== false,
      )
      .sort(
        (a, b) =>
          Number(this.can(b.conn.id, 'open').allowed) - Number(this.can(a.conn.id, 'open').allowed) ||
          Number(b.conn.id === prefer) - Number(a.conn.id === prefer) ||
          Number(b.conn.venue === 'hyperliquid') - Number(a.conn.venue === 'hyperliquid'),
      )[0]
    if (!target) return []
    const { conn } = target
    const presets = this.prefs.settings.presets
    // Margin choices low to high around the user's own; each carries the stop and target it shows.
    const spread = presetSpread(PRESET_CHOICES.openMarginUsd, presets.openMarginUsd)
    return (['long', 'short'] as const).map((side) =>
      withVariants(spread, (marginUsd) => this.openAction(conn, symbol, side, marginUsd, price), 'amount'),
    )
  }

  /**
   * A preset open as this account will run it (review = result): adding to a
   * position keeps that position's margin mode (Binance refuses to change it
   * while one is open), and the sandbox's paper account opens isolated only.
   */
  private asOpened(connectionId: string, order: OpenOrder): OpenOrder {
    const held = this.snapshots
      .get(connectionId)
      ?.positions.find((p) => p.symbol.toUpperCase() === order.symbol.toUpperCase() && p.side === order.side)
    if (held?.marginMode) return { ...order, marginMode: held.marginMode }
    return this.watches.get(connectionId)?.watch?.nudge ? { ...order, marginMode: 'isolated' } : order
  }

  /** One preset open on a coin, worded from `mark`, its reviewed terms carried for the tap. */
  private openAction(
    conn: ConnectionRow,
    symbol: string,
    side: 'long' | 'short',
    marginUsd: number,
    mark: number,
    limitPct?: number,
  ): CardAction {
    const order = this.asOpened(
      conn.id,
      presetOpen({ symbol, side, marginUsd, mark, limitPct }, this.prefs.settings.presets),
    )
    const id = encodeOpen(conn.id, symbol, side, marginUsd, limitPct)
    return {
      id,
      ...openWords(order, {
        mark,
        venue: conn.venue,
        mode: conn.mode,
        account: this.accountName(conn.id),
        held: this.heldSide(conn.id, symbol),
        heldQty: Math.abs(this.heldSize(conn.id, symbol)),
        freeUsd: this.freeFor(conn.id),
      }),
      terms: sealTerms(id, openTerms(order)),
    }
  }

  /**
   * An account card's swap and move actions, only the ones that can work now:
   * buy the first offered coin with the quote coin held on spot, sell the
   * biggest coin held, and move the quote coin between spot and perps.
   * Amounts are the user's swap preset and its neighbours, capped by what's there.
   */
  /**
   * A wallet card's swaps: on the network holding the most that can swap, buy
   * its own coin with the quote coin and sell it back, sized by the swap
   * preset and capped by what's there. Priced at the coin's cached market
   * price; the real quote is fixed when the swap runs.
   */
  private walletLensSwaps(s: AccountSnapshot): CardAction[] {
    const conn = this.watches.get(s.connectionId)?.conn
    if (this.readOnly || !conn || walletSwapsOff(conn)) return []
    const net = lensSwapNetwork(walletSwapNetworks(conn), s.holdings ?? [])
    const native = net?.coins[0]
    if (!net || !native) return []
    const price = this.cachedWalletPrice(native)
    if (!price) return []
    const wallet = walletName(conn)
    const on = (asset: string) =>
      (s.holdings ?? []).find((h) => h.asset === asset && h.network === net.name)?.valueUsd ?? 0
    const sizes = nearChoices(PRESET_CHOICES.swapUsd, this.prefs.settings.presets.swapUsd)
    const out: CardAction[] = []
    const offer = (cap: number, make: (amountUsd: number) => CardAction) => {
      const [first, ...rest] = sizes.filter((usd) => usd <= cap).map(make)
      if (first) out.push({ ...first, variants: rest.slice(0, 3) })
    }
    const ctx = { quote: net.quote, price, wallet, network: net.name }
    if (!net.nativeOnly)
      offer(on(net.quote), (amountUsd) => {
        const order = { sell: net.quote, buy: native, amountUsd, network: net.key }
        // Buying with a token: the wallet allows it first, then swaps (TON never asks twice).
        return {
          id: encodeSwap(conn.id, order),
          ...walletLensSwapWords(order, { ...ctx, prompts: net.key === TON_NETWORK ? 1 : 2 }),
        }
      })
    offer(on(native), (amountUsd) => {
      const order = { sell: native, buy: net.quote, amountUsd, network: net.key }
      return { id: encodeSwap(conn.id, order), ...walletLensSwapWords(order, { ...ctx, prompts: 1 }) }
    })
    return out
  }

  /** A wallet coin's market price from the shared cache (read in the background; null until then). */
  private cachedWalletPrice(coin: string): number | null {
    const hit = this.spotQuotes.get(`usd:${coin}`)
    if ((!hit || Date.now() - hit.at > SPOT_QUOTE_MS) && !this.spotQuoting.has(`usd:${coin}`)) {
      this.spotQuoting.add(`usd:${coin}`)
      void usdPrice(coin)
        .then((price) => {
          if (price === null) return
          this.spotQuotes.set(`usd:${coin}`, { price, at: Date.now() })
          if (!hit) this.scheduleDeckPush()
        })
        .finally(() => this.spotQuoting.delete(`usd:${coin}`))
    }
    return hit?.price ?? null
  }

  private spotActions(s: AccountSnapshot): CardAction[] {
    const entry = this.watches.get(s.connectionId)
    const watch = entry?.watch
    // A key that can move money between spot and futures but not trade spot still gets its Move.
    if (!entry || (!watch?.swap && !watch?.transfer)) return []
    const { conn } = entry
    const quote = watch.quoteCoin ?? 'USDC'
    const sizes = nearChoices(PRESET_CHOICES.swapUsd, this.prefs.settings.presets.swapUsd)
    const held = s.holdings ?? []
    const quoteOnSpot = held.find((h) => h.asset === quote)?.valueUsd ?? 0
    const ctx = { quote, venue: conn.venue, mode: conn.mode }
    const out: CardAction[] = []
    const offer = (cap: number, make: (amountUsd: number) => CardAction) => {
      const action = sizedOffer(sizes, cap, make)
      if (action) out.push(action)
    }
    const listed = watch.swapCoins?.()
    const buy = watch.swap ? offeredCoins(watch, s).find((c) => c !== quote) : undefined
    const buyPrice = buy ? this.cachedSpotPrice(conn.id, buy) : null
    if (buy && buyPrice)
      offer(quoteOnSpot, (amountUsd) => {
        const order = { sell: quote, buy, amountUsd }
        return { id: encodeSwap(conn.id, order), ...swapWords(order, { ...ctx, price: buyPrice }) }
      })
    const top = held.find(
      (h) =>
        h.asset !== quote &&
        h.amount > 0 &&
        h.valueUsd >= SWAP.minUsd &&
        (!listed || listed.includes(h.asset)),
    )
    if (top && watch.swap)
      offer(top.valueUsd, (amountUsd) => {
        const order = { sell: top.asset, buy: quote, amountUsd }
        return {
          id: encodeSwap(conn.id, order),
          ...swapWords(order, { ...ctx, price: top.valueUsd / top.amount }),
        }
      })
    if (watch.transfer) {
      for (const to of ['spot', 'perps'] as const) {
        offer(to === 'spot' ? (s.freeUsd ?? 0) : quoteOnSpot, (amountUsd) => {
          const order = { to, amountUsd }
          return { id: encodeMove(conn.id, order), ...transferWords(order, ctx) }
        })
      }
    }
    return out
  }

  /**
   * A spot price for the lens's read-back, from a cache refreshed in the
   * background (the deck is built without waiting): null until the first read,
   * then the deck is pushed again with it.
   */
  private cachedSpotPrice(connectionId: string, coin: string): number | null {
    const key = `${connectionId}:${coin}`
    const hit = this.spotQuotes.get(key)
    if ((!hit || Date.now() - hit.at > SPOT_QUOTE_MS) && !this.spotQuoting.has(key)) {
      this.spotQuoting.add(key)
      void this.spotPriceOf(connectionId, coin)
        .then((price) => {
          if (price === null) return
          this.spotQuotes.set(key, { price, at: Date.now() })
          if (!hit) this.scheduleDeckPush()
        })
        .finally(() => this.spotQuoting.delete(key))
    }
    return hit?.price ?? null
  }

  /** A spot price for the website's swap card: only on this user's own logins that can swap. */
  async spotQuote(connectionId: string, coin: string, network?: string): Promise<number | null> {
    const release = this.retain()
    try {
      await this.syncing
      const entry = this.watches.get(connectionId)
      if (entry && VENUES[entry.conn.venue].kind === 'wallet') {
        // A wallet's rate is a real quote on that network (Uniswap, Omniston), reused for 15 s.
        const { conn } = entry
        const net = network ?? walletSwapNetworks(conn)[0]?.key
        if (!net || walletSwapsOff(conn)) return null
        const key = `${connectionId}:${net}:${coin}`
        const hit = this.spotQuotes.get(key)
        if (hit && Date.now() - hit.at < WALLET_QUOTE_MS) return hit.price
        const price = await walletSpotPrice(conn, coin, net).catch(() => null)
        if (price !== null) this.spotQuotes.set(key, { price, at: Date.now() })
        return price
      }
      if (!entry?.watch?.swap) return null
      return await this.spotPriceOf(connectionId, coin)
    } finally {
      release()
    }
  }

  /**
   * A spot coin's price history for the swap page, from the login's own spot
   * book (Testnet reads Testnet). Cached a minute per coin and range: the page
   * re-asks on focus and the closes barely move inside that.
   */
  async spotChart(connectionId: string, coin: string, range: SpotChartRange): Promise<SpotPoint[] | null> {
    const release = this.retain()
    try {
      await this.syncing
      const entry = this.watches.get(connectionId)
      const watch = entry?.watch
      const wallet = entry ? VENUES[entry.conn.venue].kind === 'wallet' : false
      if (!wallet && (!watch?.swap || !watch.spotHistory)) return null
      const key = wallet ? `market:${coin}:${range}` : `${connectionId}:${coin}:${range}`
      const hit = this.spotCharts.get(key)
      if (hit && Date.now() - hit.at < SPOT_CHART_MS) return hit.points
      // Wallets swap on DEX pools with no candles: their chart is the coin's market price.
      const points = wallet
        ? await marketHistory(coin, range)
        : await (watch?.spotHistory?.(coin, range) ?? [])
      this.spotCharts.set(key, { points, at: Date.now() })
      return points
    } finally {
      release()
    }
  }

  /** A coin's price on this login's network now (Hyperliquid Testnet has its own prices). */
  private async markOf(connectionId: string, symbol: string): Promise<number | null> {
    const entry = this.watches.get(connectionId)
    const paper = entry?.watch?.mark?.(symbol.toUpperCase())
    if (paper !== undefined) return paper
    const conn = entry?.conn
    if (conn?.venue === 'hyperliquid') return midPrice(conn.mode, symbol)
    await coins.ready().catch(() => {})
    return coins.quote(symbol).price
  }

  /**
   * A new order, from the website's ticket, a coin card on the lens, or voice:
   * the same guard as every trade, then a receipt in Activity and Telegram.
   */
  private async runOpen(
    connectionId: string,
    order: OpenOrder,
    extra: Record<string, unknown> = {},
  ): Promise<Executed> {
    const entry = this.watches.get(connectionId)
    if (!entry?.watch?.open) {
      return {
        title: 'Sōba',
        result: {
          ok: false,
          headline: 'This app can’t open trades from Sōba',
          detail: 'Approve Sōba on the website',
        },
      }
    }
    const { conn } = entry
    const open = entry.watch.open
    const title = walletName(conn)
    const blocked = this.refusal(conn.id, 'open', riskUsd({ kind: 'open', connectionId, order }))
    if (blocked) return { title, result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] } }
    // The reviewed stop and target are sent as shown, never moved; if the price has already
    // passed one, nothing is sent and the wearer reviews again.
    if (order.stop !== null || order.takeProfit !== null) {
      const mark = await this.markOf(connectionId, order.symbol)
      const long = order.side === 'long'
      const passed =
        mark !== null &&
        ((order.stop !== null && (long ? order.stop >= mark : order.stop <= mark)) ||
          (order.takeProfit !== null && (long ? order.takeProfit <= mark : order.takeProfit >= mark)))
      if (passed)
        return {
          title,
          mode: conn.mode,
          result: {
            ok: false,
            headline: 'Not sent',
            detail: 'The price passed your stop or target: review again',
          },
        }
    }
    const clientRef = newClientRef()
    const before = this.heldSize(conn.id, order.symbol)
    const up = order.side === 'long' ? 1 : -1
    const mark = await this.markOf(connectionId, order.symbol)
    const at = order.orderType === 'limit' || order.orderType === 'stop' ? (order.price ?? mark) : mark
    const sent = at ? (up * order.sizeUsd) / at : undefined
    // An order on the side already held adds to that position, and its receipt says so.
    const adds = !order.reduceOnly && before !== 0 && Math.sign(before) === up
    return this.sendMoney({
      conn,
      title,
      target: order.symbol,
      kind: order.reduceOnly ? 'reduce' : 'open',
      label: order.reduceOnly
        ? `Reduce ${order.symbol}`
        : `${up > 0 ? 'Long' : 'Short'} ${order.symbol} ${order.leverage}x · $${Math.round(order.sizeUsd).toLocaleString('en-US')}`,
      instrument: order.symbol,
      clientRef,
      detail: { order, before, sent: sent ?? null, ...extra },
      send: () =>
        this.sending(conn.id, open({ ...order, clientRef })).then((r) => this.remembered(connectionId, r)),
      evidence: this.orderEvidence(conn.id, order.symbol, clientRef, before, sent),
      after: async (result) => {
        if (adds && result.ok && !result.resting) result.headline = addedWords(result.headline)
        return undefined
      },
    })
  }

  /** Cancel a waiting order (a limit, a stop, a target, a TWAP). */
  /**
   * A new bet's review: the market must still take orders; a market bet is
   * priced from the order book now (what the dollars buy, the worst level it
   * reaches), a limit bet sized to whole hundredths of a share at its price.
   */
  private async wordBet(
    req: Extract<TradeRequest, { kind: 'placeBet' }>,
  ): Promise<{ order: TradeOrder; label: string; confirm: CardLine[] } | { refusal: string[] }> {
    const entry = this.watches.get(req.connectionId)
    if (!entry)
      return { refusal: ['That app isn’t in this view', 'Switch Mainnet / Testnet, or reconnect it'] }
    const { conn, watch } = entry
    if (conn.venue !== 'polymarket')
      return { refusal: ['Bets go on Polymarket', 'Pick your Polymarket login'] }
    if (!watch?.placeBet)
      return {
        refusal:
          conn.mode === 'test'
            ? ['Testnet is read-only here', 'Switch to Live to bet']
            : ['This connection is read-only', 'Turn on trading on the website'],
      }
    const found = await betMarketOf(req.slug, req.tokenId).catch(() => undefined)
    if (found === undefined) return { refusal: ['Couldn’t reach Polymarket', 'Try again in a moment'] }
    if (!found) return { refusal: ['That market is gone', 'It may have closed'] }
    const { event, market } = found
    const refusal = betRefusal(market)
    if (refusal) return { refusal }
    const outcome = market.outcomes.find((o) => o.tokenId === req.tokenId)!
    const base: BetOrder = {
      slug: event.slug,
      question: betName(event, market),
      outcome: outcome.name,
      tokenId: outcome.tokenId,
      usd: req.usd,
      tick: market.tick,
      minShares: market.minShares,
      negRisk: market.negRisk,
    }
    const account = this.accountName(conn.id)
    if (req.limitPrice !== undefined) {
      const sized = limitShares(market, req.usd, req.limitPrice)
      if ('refusal' in sized) return { refusal: sized.refusal }
      const order: BetOrder = { ...base, limitPrice: req.limitPrice, shares: sized.shares }
      const words = betWords(order, null, account)
      return {
        order: { kind: 'bet', connectionId: conn.id, order },
        label: words.label,
        confirm: words.confirm,
      }
    }
    const quote = await betQuote(outcome.tokenId, req.usd).catch(() => undefined)
    if (quote === undefined)
      return { refusal: ['Couldn’t read Polymarket’s prices', 'Try again in a moment'] }
    if (!quote)
      return { refusal: [`Not enough ${outcome.name} for sale now`, 'Try a smaller bet or a limit price'] }
    const order: BetOrder = { ...base, worstPrice: quote.worstPrice }
    const words = betWords(order, quote, account)
    return {
      order: { kind: 'bet', connectionId: conn.id, order },
      label: words.label,
      confirm: words.confirm,
    }
  }

  /** A reviewed bet, sent once: the same guard as every trade, then a receipt in Activity and Telegram. */
  private async runBet(
    connectionId: string,
    order: BetOrder,
    extra: Record<string, unknown> = {},
  ): Promise<Executed> {
    const entry = this.watches.get(connectionId)
    const title = entry ? walletName(entry.conn) : 'Polymarket'
    if (!entry?.watch?.placeBet) {
      return {
        title,
        target: 'bet',
        result: {
          ok: false,
          headline: 'This connection is read-only',
          detail: 'Turn on trading on the website',
        },
      }
    }
    const { conn, watch } = entry
    const blocked = this.refusal(conn.id, 'bet', order.usd)
    if (blocked)
      return { title, target: 'bet', result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] } }
    const place = watch.placeBet!
    return this.sendMoney({
      conn,
      title,
      target: 'bet',
      kind: 'buy',
      label: `Bet $${order.usd} on ${order.outcome}`,
      instrument: order.tokenId,
      detail: { bet: order, market: order.question, ...extra },
      receipt: order.question,
      send: () => place(order).then((r) => this.remembered(connectionId, r)),
      after: async (result) => {
        if (result.ok) {
          this.ownPredictionTrades.push({ connectionId, tokenId: order.tokenId, side: 'buy', at: Date.now() })
          if (this.ownPredictionTrades.length > OWN_ORDERS_KEPT) this.ownPredictionTrades.shift()
        }
        void watch.refresh()
        return undefined
      },
    })
  }

  /** Earn positions for the lens and voice, from the last read; a stale one starts a new read. */
  /** More ▸ Earn: what earns, and its moves (put more in, take some out), each read back first. */
  private earnLensCard(): Card | null {
    const products = this.earnForLens()
    const actions = this.readOnly ? [] : products.flatMap((p) => this.earnLensActions(p)).slice(0, 8)
    return earningCard(products, Date.now(), actions)
  }

  /**
   * One product's lens moves: in from what's free, out of what's in, each a
   * part (swipe 25%, 50%, All), its amount sealed so the read-back is what's
   * sent. None where the browser wallet must sign, or the app can't move it.
   */
  private earnLensActions(p: EarnProduct): CardAction[] {
    if (p.signer === 'browser' || this.refusal(p.connectionId, 'earn')) return []
    const account = this.accountName(p.connectionId)
    const order = (action: 'deposit' | 'withdraw', part: number): EarnOrder => {
      const base = action === 'deposit' ? (p.available ?? 0) : (p.position?.amount ?? 0)
      return {
        product: p,
        action,
        amount: (base * part) / 100,
        ...(action === 'withdraw' && part === 100 ? { all: true } : {}),
      }
    }
    const make = (action: 'deposit' | 'withdraw', part: number): CardAction => {
      const o = order(action, part)
      const id = encodeEarnLens(p.connectionId, p.key, action, part)
      return {
        id,
        ...earnWords(o, account, earnUsd(o) || null),
        tag: part === 100 ? 'All' : `${part}%`,
        terms: sealTerms(id, JSON.stringify({ amount: o.amount })),
      }
    }
    return (['deposit', 'withdraw'] as const).flatMap((action) => {
      if (!p.can.includes(action)) return []
      // Only parts worth sending (the smallest move any product takes).
      const parts = EARN_PARTS.filter((part) => earnUsd(order(action, part)) >= EARN.minUsd)
      if (!parts.length) return []
      return [withVariants({ values: [...parts], index: 0 }, (part) => make(action, part), 'amount')]
    })
  }

  /** A lens Earn move: the product as it is now, for the amount read back, never more than is there. */
  private async executeLensEarn(
    move: NonNullable<ReturnType<typeof decodeEarnLens>>,
    actionId: string,
    terms?: string,
  ): Promise<Executed> {
    const name = this.accountName(move.connectionId)
    const not = (detail: string): Executed => ({
      title: name,
      result: { ok: false, headline: 'Not sent', detail },
    })
    const product = (await this.earnProducts()).find(
      (p) => p.connectionId === move.connectionId && p.key === move.key,
    )
    if (!product) return not('That isn’t offered here now')
    if (!product.can.includes(move.action)) return not(product.off ?? 'Sōba can’t do that here now')
    const sealed = unsealTerms(actionId, terms)
    const amount = sealed ? (JSON.parse(sealed) as { amount?: number }).amount : undefined
    if (typeof amount !== 'number' || !(amount > 0)) return not('Review it again')
    const there = move.action === 'deposit' ? (product.available ?? 0) : (product.position?.amount ?? 0)
    if (amount > there * 1.000001) return not(`Only ${formatQty(there)} ${product.asset} there now`)
    return this.runEarn(move.connectionId, {
      product,
      action: move.action,
      amount,
      ...(move.action === 'withdraw' && move.part === 100 ? { all: true } : {}),
    })
  }

  private earnForLens(): EarnProduct[] {
    const view = this.earnView
    if (Date.now() - view.at > LENS_EARN_MS && !view.reading) {
      view.reading = true
      void this.earnProducts(this.mode)
        .then((products) => {
          if (view !== this.earnView) return
          view.products = products
          view.at = Date.now()
          this.scheduleDeckPush()
        })
        .catch(() => {})
        .finally(() => {
          if (view === this.earnView) view.reading = false
        })
    }
    return view.products
  }

  private resetEarn(): void {
    this.earnView = { products: [], at: 0, reading: false }
    this.earnCache.clear()
  }

  /**
   * Every app's Earn products, with what it holds in each: its
   * own venue's (Hyperliquid, exchanges) or its wallet's (Tonstakers, Aave,
   * Lido). Each app is read at most once a minute; one that fails gives none.
   */
  async earnProducts(mode: Mode = this.mode): Promise<EarnProduct[]> {
    const view = this.earnView
    await this.syncing
    if (mode !== this.mode || view !== this.earnView) return []
    const reads = [...this.watches.values()]
      .filter(({ conn }) => conn.mode === mode)
      .map(({ conn, watch }) => {
        const hit = this.earnCache.get(conn.id)
        if (hit && Date.now() - hit.at < EARN.readTtlMs) return hit.products
        const snapshot = this.snapshots.get(conn.id)
        const products = (
          VENUES[conn.venue].kind === 'wallet'
            ? walletEarn(conn, snapshot?.holdings ?? [])
            : watch?.earn
              ? watch.earn(snapshot)
              : Promise.resolve([])
        ).catch((): EarnProduct[] => [])
        this.earnCache.set(conn.id, { at: Date.now(), products })
        return products
      })
    const products = (await Promise.all(reads)).flat()
    return mode === this.mode && view === this.earnView ? products : []
  }

  /** An Earn move's review: the product must still offer it, for no more than is there. */
  private async wordEarn(
    req: Extract<TradeRequest, { kind: 'earn' }>,
  ): Promise<{ order: TradeOrder; label: string; confirm: CardLine[] } | { refusal: string[] }> {
    const product = (await this.earnProducts()).find(
      (p) => p.connectionId === req.connectionId && p.key === req.product,
    )
    if (!product) return { refusal: ['That isn’t offered here now', 'Open Earn again'] }
    if (product.signer === 'browser')
      return { refusal: ['Your wallet signs this one', 'Do it on the website’s Earn page'] }
    if (!product.can.includes(req.action))
      return { refusal: [product.off ?? 'Sōba can’t do that here now', 'Open Earn on the website'] }
    const fits = (amount: number, max: number | null) => max === null || amount <= max * 1.000001
    if (req.action === 'deposit' && !fits(req.amount, product.available))
      return {
        refusal: [`Only ${formatQty(product.available ?? 0)} ${product.asset} free`, 'Pick a smaller amount'],
      }
    if (req.action === 'withdraw' && !req.all && !fits(req.amount, product.position?.amount ?? 0))
      return {
        refusal: [
          `Only ${formatQty(product.position?.amount ?? 0)} ${product.asset} in it`,
          'Pick a smaller amount',
        ],
      }
    const order: EarnOrder = {
      product,
      action: req.action,
      amount: req.action === 'faucet' ? 100 : req.all ? (product.position?.amount ?? req.amount) : req.amount,
      ...(req.all ? { all: true } : {}),
    }
    const words = earnWords(order, this.accountName(req.connectionId), earnUsd(order) || null)
    return {
      order: { kind: 'earn', connectionId: req.connectionId, order },
      label: words.label,
      confirm: words.confirm,
    }
  }

  /** An Earn move, sent once: through Sōba's key here, or the wallet's own approval (then it waits). */
  private async runEarn(
    connectionId: string,
    order: EarnOrder,
    extra: Record<string, unknown> = {},
  ): Promise<Executed> {
    const entry = this.watches.get(connectionId)
    const title = entry ? walletName(entry.conn) : 'Sōba'
    if (!entry)
      return { title, result: { ok: false, headline: 'Not sent', detail: 'That app isn’t here any more' } }
    const blocked = this.refusal(connectionId, 'earn', order.action === 'deposit' ? earnUsd(order) : 0)
    if (blocked) return { title, result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] } }
    this.resetEarn()
    const what = earnLabel(order)
    if (order.product.signer === 'wallet')
      return this.startWalletJob(connectionId, {
        kind: 'earn',
        what,
        // Supplying a token may need its approval first: the wallet then asks twice.
        prompts: order.action === 'deposit' && order.product.kind === 'lend' ? 2 : 1,
        detail: {
          earn: { product: order.product.key, action: order.action, amount: order.amount },
          ...extra,
        },
        run: (c) => runWalletEarn(c, order),
      })
    if (!entry.watch?.earnMove)
      return {
        title,
        result: { ok: false, headline: 'Sōba can’t move this one', detail: 'Do it on the website' },
      }
    const { conn } = entry
    const move = entry.watch.earnMove
    return this.sendMoney({
      conn,
      title,
      kind: 'earn',
      label: what,
      detail: { earn: { product: order.product.key, action: order.action, amount: order.amount }, ...extra },
      send: () => move(order),
      after: async () => {
        this.resetEarn()
        return undefined
      },
    })
  }

  private async runCancel(
    connectionId: string,
    order: VenueOrder,
    extra: Record<string, unknown> = {},
  ): Promise<Executed> {
    const entry = this.watches.get(connectionId)
    const title = entry ? walletName(entry.conn) : 'Sōba'
    if (!entry?.watch?.cancel) {
      return {
        title,
        result: {
          ok: false,
          headline: 'This app can’t cancel from Sōba',
          detail: 'Approve Sōba on the website',
        },
      }
    }
    const blocked = this.refusal(connectionId, 'cancel')
    if (blocked) return { title, result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] } }
    const { conn } = entry
    const cancel = entry.watch.cancel
    return this.sendMoney({
      conn,
      title,
      kind: 'cancel',
      label: `Cancel ${order.kind} ${order.side} ${order.symbol}`,
      instrument: order.symbol,
      detail: { order, ...extra },
      send: () => cancel(order),
      after: async (result) => {
        if (result.ok && order.kind === 'stop')
          this.invalidateProtection(connectionId, order.instrument, order.side === 'sell' ? 'long' : 'short')
        // The row that placed it turns Cancelled too.
        if (result.ok) await markOrderCancelled(this.userId, connectionId, order.orderId).catch(() => {})
        return undefined
      },
    })
  }

  /**
   * A swap or a spot ↔ perps move: the same guard as every trade (paused or
   * expired approvals refuse), then a receipt in Activity and Telegram.
   */
  private async runMove(
    connectionId: string,
    move: { kind: 'swap'; order: SwapOrder } | { kind: 'transfer'; order: TransferOrder },
    extra: Record<string, unknown> = {},
  ): Promise<Executed> {
    const entry = this.watches.get(connectionId)
    const title = entry ? walletName(entry.conn) : 'Sōba'
    const watch = entry?.watch
    const can = move.kind === 'swap' ? watch?.swap : watch?.transfer
    if (!entry || !watch || !can) {
      return {
        title,
        result: {
          ok: false,
          headline: 'This app can’t do that from Sōba',
          detail: 'Approve Sōba on the website',
        },
      }
    }
    const spends = move.kind === 'swap' && move.order.sell === (watch.quoteCoin ?? 'USDC')
    const blocked = this.refusal(
      connectionId,
      move.kind === 'swap' ? 'swap' : 'move',
      spends ? move.order.amountUsd : 0,
    )
    if (blocked) return { title, result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] } }
    const { conn } = entry
    return this.sendMoney({
      conn,
      title,
      kind: move.kind,
      label:
        move.kind === 'swap'
          ? `Swap ${move.order.sell} to ${move.order.buy}`
          : `Move $${move.order.amountUsd} to ${move.order.to}`,
      detail: { order: move.order, ...extra },
      send: () =>
        move.kind === 'swap'
          ? (watch.swap as NonNullable<VenueWatch['swap']>)(move.order)
          : (watch.transfer as NonNullable<VenueWatch['transfer']>)(move.order),
      after: async (result) => {
        if (result.ok) this.pushDeckNow()
        return undefined
      },
    })
  }

  /**
   * Money to where an app trades: the app's own
   * demo top-up, or a move from Funding to trading. One send, through the
   * money flow, from the lens, the website or voice.
   */
  async fund(action: FundAction, extra: Record<string, unknown> = {}): Promise<Executed> {
    const entry = this.watches.get(action.connectionId)
    const title = entry ? walletName(entry.conn) : 'Sōba'
    const watch = entry?.watch
    const can = action.kind === 'topup' ? watch?.topUp : watch?.moveFromFunding
    if (!entry || !watch || !can)
      return { title, result: { ok: false, headline: 'This app can’t do that from Sōba' } }
    const blocked = this.refusal(action.connectionId, action.kind === 'topup' ? 'deposit' : 'move')
    if (blocked) return { title, result: { ok: false, headline: blocked[0] ?? '', detail: blocked[1] } }
    return this.sendMoney({
      conn: entry.conn,
      title,
      kind: action.kind === 'topup' ? 'topup' : 'transfer',
      label: action.kind === 'topup' ? 'Get demo money' : `Move $${action.amountUsd} from Funding`,
      detail: { fund: action, ...extra },
      send: () =>
        action.kind === 'topup'
          ? (watch.topUp as NonNullable<VenueWatch['topUp']>)()
          : (watch.moveFromFunding as NonNullable<VenueWatch['moveFromFunding']>)(
              action.coin,
              action.amountUsd,
            ),
      after: async (result) => {
        if (result.ok) this.pushDeckNow()
        return undefined
      },
    })
  }

  /**
   * Add money on one app, for the website: where
   * its money is, and the ways to get more there in this world, in order.
   */
  fundView(connectionId: string): FundView | null {
    const entry = this.watches.get(connectionId)
    const conn = entry?.conn ?? this.connections.find((c) => c.id === connectionId)
    if (!conn) return null
    const watch = entry?.watch
    const name = walletName(conn)
    const s = this.snapshots.get(connectionId)
    const view = this.moneyView(connectionId)
    const ready = view ? readiness(view, 0) : null
    const routes: FundRoute[] = []
    const instant = 'Instant · stays in your account'
    const inFunding = s?.wallets?.elsewhere.find((w) => w.name === 'Funding')
    if (watch?.moveFromFunding && inFunding && inFunding.usd >= 1)
      routes.push({
        kind: 'move-funding',
        title: `Move ${formatUsd(inFunding.usd)} from Funding`,
        detail: instant,
        coin: inFunding.coin,
        amountUsd: Math.floor(inFunding.usd * 100) / 100,
      })
    const onSpot = s?.wallets?.elsewhere.find((w) => w.name === 'spot')
    if (watch?.transfer && onSpot && onSpot.usd >= 1)
      routes.push({
        kind: 'move-spot',
        title: `Move ${formatUsd(onSpot.usd)} from spot`,
        detail: instant,
        amountUsd: Math.floor(onSpot.usd * 100) / 100,
      })
    const plan = PRACTICE_TOP_UP[conn.venue as keyof typeof PRACTICE_TOP_UP]
    if (watch?.topUp && conn.mode === 'test' && plan)
      routes.push({
        kind: 'top-up',
        title: 'Get demo money',
        detail: `${plan.usd.toLocaleString('en-US')} USDT · ${plan.limit}`,
        usd: plan.usd,
      })
    const real = conn.mode === 'live'
    switch (conn.venue) {
      case 'hyperliquid':
        routes.push(
          real
            ? {
                kind: 'deposit',
                source: 'hyperliquid',
                title: 'Deposit USDC',
                detail: 'On Arbitrum, from this wallet · at least 5 USDC',
                from: conn.accountRef,
                minUsd: 5,
              }
            : {
                kind: 'at-app',
                title: 'Get 1,000 demo USDC',
                detail: 'From Hyperliquid Testnet',
                steps: [
                  'Hyperliquid gives demo money only to wallets with one real deposit',
                  'Open the faucet with this wallet and claim',
                  'It shows here a moment later',
                ],
                url: FUND_LINKS.hyperliquidFaucet,
              },
        )
        break
      case 'binance':
        if (!real)
          routes.push({
            kind: 'at-app',
            title: 'On Binance Demo',
            detail: 'Move between Spot and Futures, or reset',
            steps: [
              'Open Binance Demo',
              MOVE_AT_APP.binance?.steps ?? 'Assets → Transfer',
              'Or Assets → pick Spot or Futures → Reset',
            ],
            url: FUND_LINKS.binanceDemo,
          })
        else if (watch?.depositAddress)
          routes.push({
            kind: 'deposit',
            source: 'exchange',
            title: 'Deposit USDT or USDC',
            detail: 'Lands on spot',
          })
        break
      case 'bybit':
      case 'okx':
        if (real && watch?.depositAddress)
          routes.push({
            kind: 'deposit',
            source: 'exchange',
            title: 'Deposit USDT or USDC',
            detail: 'Lands in Funding, then move it to trading',
          })
        break
      case 'coinbase':
        routes.push({
          kind: 'at-app',
          title: 'Add cash on Coinbase',
          detail: 'Coinbase takes deposits in its own app',
          steps: ['Open Coinbase', 'Add cash, or send crypto in', 'It shows here once it lands'],
          url: FUND_LINKS.coinbase,
        })
        break
      case 'polymarket':
        routes.push({
          kind: 'deposit',
          source: 'polymarket',
          title: 'Deposit',
          detail: 'Polymarket turns it into dollars to bet with',
        })
        break
      case 'gram':
        routes.push(
          real
            ? {
                kind: 'deposit',
                source: 'wallet',
                title: 'Receive TON or a token',
                detail: 'This wallet’s address',
              }
            : {
                kind: 'at-app',
                title: 'Get test GRAM',
                detail: 'TON’s test giver sends 2 an hour',
                steps: ['Open the test giver in Telegram', 'Send it this wallet’s testnet address'],
                url: FUND_LINKS.tonTestGiver,
              },
        )
        break
      case 'trust':
        routes.push(
          real
            ? {
                kind: 'deposit',
                source: 'wallet',
                title: 'Receive coins',
                detail: 'This wallet’s address, per network',
              }
            : isServerWallet(conn)
              ? {
                  kind: 'at-app',
                  title: 'Get test ETH',
                  detail: 'Arbitrum Sepolia’s faucet',
                  steps: ['Open the faucet', 'Ask for test ETH on Arbitrum Sepolia to this address'],
                  url: FUND_LINKS.arbitrumSepoliaFaucet,
                }
              : {
                  kind: 'at-app',
                  title: 'Get test coins',
                  detail: 'Base Sepolia’s faucet',
                  steps: ['Open the faucet', 'Ask for test ETH or USDC to this address'],
                  url: FUND_LINKS.baseSepoliaFaucet,
                },
        )
        break
    }
    return {
      connectionId,
      app: name,
      venue: conn.venue,
      world: real ? 'Real' : 'Demo',
      totalUsd: s?.accountValueUsd ?? null,
      free: view?.free ?? null,
      elsewhere: view?.elsewhere ?? [],
      readiness: ready
        ? {
            state: ready.state,
            copy: ready.copy,
            fixCopy: ready.fixCopy,
            freeUsd: ready.freeUsd,
            short: readinessShort(ready),
          }
        : { state: 'ready', copy: '', fixCopy: null, freeUsd: 0, short: null },
      routes,
    }
  }

  /** Deposits being watched, by app: what was there when the address was shown, and until when. */
  private readonly arrivals = new Map<
    string,
    { from: number; until: number; timer: ReturnType<typeof setInterval> }
  >()

  /** Cash an app holds where deposits land (free, spot cash, Funding): what an arrival raises. */
  private cashOf(connectionId: string): number {
    const s = this.snapshots.get(connectionId)
    if (!s) return 0
    const free = s.wallets ? (s.wallets.free?.usd ?? 0) : (s.freeUsd ?? 0)
    return free + (s.wallets?.elsewhere ?? []).reduce((sum, w) => sum + w.usd, 0)
  }

  /**
   * A deposit address was shown: read the app every 15 s
   * for 30 minutes, and say when money arrives, on the lens if worn, else
   * Telegram, and the bell always. Showing it again extends the watch.
   */
  watchArrival(connectionId: string): void {
    const conn = this.watches.get(connectionId)?.conn
    if (!conn) return
    const until = Date.now() + ARRIVAL.watchMs
    const watching = this.arrivals.get(connectionId)
    if (watching) {
      watching.until = until
      return
    }
    const release = this.hold()
    const from = this.cashOf(connectionId)
    const stop = () => {
      const w = this.arrivals.get(connectionId)
      if (w) clearInterval(w.timer)
      this.arrivals.delete(connectionId)
      release()
    }
    const timer = setInterval(() => {
      const w = this.arrivals.get(connectionId)
      if (!w) return
      void this.refreshConnection(connectionId).catch(() => false)
      const added = this.cashOf(connectionId) - w.from
      // Prices move a little; a deposit is a step up in cash.
      if (added >= Math.max(1, w.from * ARRIVAL.minShare)) {
        stop()
        this.sayArrived(connectionId, added)
      } else if (Date.now() > w.until) stop()
    }, ARRIVAL.everyMs)
    this.arrivals.set(connectionId, { from, until, timer })
  }

  private sayArrived(connectionId: string, added: number): void {
    const conn = this.watches.get(connectionId)?.conn
    if (!conn) return
    const name = walletName(conn)
    const inFunding = (this.snapshots.get(connectionId)?.wallets?.elsewhere ?? []).some(
      (w) => w.name === 'Funding' && w.usd >= added * 0.9,
    )
    // Money that landed in Funding carries its own move, so Tap does it rather than nothing.
    const money = inFunding ? this.fundCard(conn, name) : null
    const move = money?.card.actions.find((a) => a.id === money.funding)
    const lines = [
      `${formatUsd(added)} arrived on ${name}`,
      inFunding
        ? move
          ? 'In Funding · tap to move it to trading'
          : 'In Funding · move it to trading'
        : 'Ready to use',
    ]
    for (const lens of this.looking())
      lens.pushInterrupt({
        id: `arrived:${connectionId}:${Date.now()}`,
        kind: 'notice',
        title: `Arrived ${GLYPH.dot} ${name}`,
        mode: conn.mode,
        app: conn.id,
        body: lines.map((text, i) => ({ text, tone: i === 0 ? ('bright' as const) : ('normal' as const) })),
        actions: move ? [move] : [],
      })
    hub.publishAlert(this.userId, {
      title: 'Arrived',
      lines,
      summary: lines.join(' · '),
      about: { mode: conn.mode, venue: conn.venue, tone: 'up' },
      at: Date.now(),
    })
    if (this.looking().length === 0)
      void telegramNotice(this.userId, 'receipt', { title: `Arrived · ${name}`, text: [lines.join(' · ')] })
    this.pushDeckNow()
  }

  /**
   * An app's own Add money actions on the lens: its demo top-up, and the
   * move of what sits in Funding. Null when it has neither.
   */
  private fundCard(
    conn: ConnectionRow,
    name: string,
  ): { card: Card; topUp?: string; funding?: string } | null {
    const watch = this.watches.get(conn.id)?.watch
    const actions: CardAction[] = []
    let topUp: string | undefined
    let funding: string | undefined
    const plan = PRACTICE_TOP_UP[conn.venue as keyof typeof PRACTICE_TOP_UP]
    if (watch?.topUp && conn.mode === 'test' && plan) {
      const action: FundAction = { connectionId: conn.id, kind: 'topup' }
      topUp = encodeFund(action)
      actions.push({ id: topUp, ...fundWords(action, { app: name, topUpUsd: plan.usd, limit: plan.limit }) })
    }
    const inFunding = this.snapshots.get(conn.id)?.wallets?.elsewhere.find((w) => w.name === 'Funding')
    if (watch?.moveFromFunding && inFunding && inFunding.usd >= 1) {
      const action: FundAction = {
        connectionId: conn.id,
        kind: 'funding',
        coin: inFunding.coin,
        amountUsd: Math.floor(inFunding.usd * 100) / 100,
      }
      funding = encodeFund(action)
      actions.push({ id: funding, ...fundWords(action, { app: name }) })
    }
    if (!actions.length) return null
    return {
      card: {
        id: `money:${conn.id}`,
        kind: 'account',
        title: name,
        mode: conn.mode,
        app: conn.id,
        body: [{ text: 'Add money', tone: 'bright' }],
        actions,
      },
      topUp,
      funding,
    }
  }

  /** A spot coin's price on this login's network now (Hyperliquid's spot book; elsewhere the shared quote). */
  private async spotPriceOf(connectionId: string, coin: string): Promise<number | null> {
    const watch = this.watches.get(connectionId)?.watch
    if (watch?.spotPrice) return watch.spotPrice(coin).catch(() => null)
    await coins.ready().catch(() => {})
    return coins.quote(coin).price
  }

  /** A website request as an order on a real position, bet or coin, with the lens's words for it. */
  private async wordRequest(
    req: TradeRequest,
  ): Promise<{ order: TradeOrder; label: string; confirm: CardLine[] } | { refusal: string[] }> {
    const snapshot = this.snapshots.get(req.connectionId)
    const entry = this.watches.get(req.connectionId)
    const watch = entry?.watch
    if (req.kind === 'open') {
      if (!entry || !watch?.open)
        return { refusal: ['This app can’t open trades from Sōba', 'Approve Sōba on the website'] }
      const { conn } = entry
      if (watch.lists?.(req.symbol) === false)
        return {
          refusal: [
            `${req.symbol} isn’t on ${walletName(conn)}`,
            conn.mode === 'test' ? 'Testnet lists fewer coins' : 'Pick another coin',
          ],
        }
      const refused = entryRefusal(conn.venue, { ...req, stop: req.stopLoss })
      if (refused) return { refusal: conditionLines(refused) }
      const mark = await this.markOf(conn.id, req.symbol)
      if (mark === null) return { refusal: [`No price for ${req.symbol} right now`, 'Try again in a moment'] }
      const max = watch.maxLeverage?.(req.symbol)
      if (max !== undefined && req.leverage > max)
        return { refusal: [`${req.symbol} goes up to ${max}x`, 'Pick a lower leverage'] }
      const order: OpenOrder = {
        symbol: req.symbol,
        side: req.side,
        sizeUsd: req.sizeUsd,
        leverage: req.leverage,
        marginMode: req.marginMode,
        orderType: req.orderType,
        price: req.price,
        twapMinutes: req.twapMinutes,
        reduceOnly: req.reduceOnly,
        stop: req.stopLoss,
        takeProfit: req.takeProfit,
      }
      if (
        order.reduceOnly &&
        !snapshot?.positions.some((p) => p.symbol === req.symbol && p.side !== req.side)
      )
        return {
          refusal: [
            `No ${req.side === 'long' ? 'short' : 'long'} ${req.symbol} to reduce`,
            'Turn off reduce only',
          ],
        }
      const blocked = checkOpenOrder(order, mark)
      if (blocked) return { refusal: blocked }
      return {
        order: { kind: 'open', connectionId: conn.id, order },
        ...openWords(order, {
          mark,
          venue: conn.venue,
          mode: conn.mode,
          account: this.accountName(conn.id),
          held: this.heldSide(conn.id, order.symbol),
        }),
      }
    }
    if (req.kind === 'cancel') {
      const order = snapshot?.orders?.find((o) => o.orderId === req.orderId)
      if (!order) return { refusal: ['That order is gone', 'It filled or was cancelled'] }
      if (!watch?.cancel)
        return { refusal: ['This app can’t cancel from Sōba', 'Approve Sōba on the website'] }
      return {
        order: { kind: 'cancel', connectionId: req.connectionId, order },
        ...cancelWords(order, this.accountName(req.connectionId)),
      }
    }
    if (req.kind === 'swap' && entry && VENUES[entry.conn.venue].kind === 'wallet') {
      const { conn } = entry
      const off = walletSwapsOff(conn)
      if (off) return { refusal: off }
      const networks = walletSwapNetworks(conn)
      const network = networks.find((n) => n.key === (req.network ?? networks[0]?.key))
      if (!network) return { refusal: ['That network doesn’t swap from this wallet', 'Pick another network'] }
      const held = snapshot?.holdings?.find((h) => h.asset === req.sell && h.network === network.name)
      if (snapshot?.holdings && (held?.valueUsd ?? 0) < req.amountUsd * 0.99)
        return {
          refusal: [
            `Only $${(held?.valueUsd ?? 0).toFixed(2)} of ${req.sell} on ${network.name}`,
            'Pick a smaller amount',
          ],
        }
      const order: SwapOrder = {
        sell: req.sell,
        buy: req.buy,
        amountUsd: req.amountUsd,
        network: network.key,
      }
      try {
        const q = await quoteWalletSwap(conn, { ...order, network: network.key })
        return {
          order: { kind: 'swap', connectionId: conn.id, order, quote: network.quote },
          ...walletSwapWords(order, q, { quote: network.quote, wallet: walletName(conn) }),
        }
      } catch (error) {
        return {
          refusal: [error instanceof Error ? error.message : 'Couldn’t price that swap', 'Nothing was sent'],
        }
      }
    }
    if (req.kind === 'send') {
      if (!entry || VENUES[entry.conn.venue].kind !== 'wallet')
        return { refusal: ['Only wallets send from Sōba', 'Connect Trust Wallet or Gram'] }
      const { conn } = entry
      const wallet = walletName(conn)
      const ton = conn.venue === 'gram'
      const chain = ton ? null : chainByKey(req.network)
      const approved = Array.isArray(conn.meta.chains) ? (conn.meta.chains as string[]) : []
      if (!ton && (!chain || !walletChains(conn.mode).includes(chain) || !approved.includes(caip(chain))))
        return { refusal: [`${wallet} didn’t approve that network`, 'Reconnect it and allow the network'] }
      if (ton && req.network !== TON_NETWORK) return { refusal: ['Gram sends on TON', 'Pick TON'] }
      const to = ton ? parseTonAddress(req.to) : isAddress(req.to.trim()) ? getAddress(req.to.trim()) : null
      if (!to)
        return {
          refusal: [ton ? 'That isn’t a TON address' : 'That isn’t an address', 'Check it and paste again'],
        }
      if (!ton && to.toLowerCase() === conn.accountRef.toLowerCase())
        return { refusal: ['That’s this wallet', 'Paste someone else’s address'] }
      if (ton && req.asset !== 'TON') return { refusal: ['Gram sends TON from Sōba', 'Pick TON'] }
      if (chain && req.asset !== chain.native && !chain.tokens.some((t) => t.symbol === req.asset))
        return { refusal: [`${req.asset} isn’t on ${chain.name}`, 'Pick another coin'] }
      const networkName = chain?.name ?? (conn.mode === 'test' ? 'TON testnet' : 'TON')
      const held = snapshot?.holdings?.find((h) => h.asset === req.asset && h.network === networkName)
      if (snapshot?.holdings && (held?.amount ?? 0) < req.amount)
        return {
          refusal: [
            `Only ${Number((held?.amount ?? 0).toFixed(6))} ${req.asset} on ${networkName}`,
            'Send less',
          ],
        }
      const price = await usdPrice(req.asset)
      const shown = ton ? friendlyTon(to, conn.mode) : to
      return {
        order: {
          kind: 'walletSend',
          connectionId: conn.id,
          send: {
            network: req.network,
            asset: req.asset,
            to: shown,
            amount: req.amount,
            valueUsd: (price ?? 0) * req.amount,
          },
        },
        ...walletSendWords({ amount: req.amount, asset: req.asset, network: networkName, to: shown, wallet }),
      }
    }
    if (req.kind === 'swap') {
      if (!entry || !watch?.swap)
        return { refusal: ['This app can’t swap from Sōba', 'Approve Sōba on the website'] }
      const { conn } = entry
      const quote = watch.quoteCoin ?? 'USDC'
      if (req.sell === req.buy) return { refusal: ['Pick two different coins', `${req.sell} to ${req.sell}`] }
      if (req.sell !== quote && req.buy !== quote)
        return { refusal: [`Swap through ${quote}`, `${req.sell} to ${quote}, then ${quote} to ${req.buy}`] }
      const coin = req.sell === quote ? req.buy : req.sell
      const listed = watch.swapCoins?.()
      if (listed && !listed.includes(coin))
        return {
          refusal: [
            `${coin} doesn’t swap here`,
            conn.mode === 'test' ? 'Testnet lists fewer coins' : 'Pick another coin',
          ],
        }
      const price = await this.spotPriceOf(conn.id, coin)
      if (price === null) return { refusal: [`No price for ${coin} right now`, 'Try again in a moment'] }
      // What's being sold has to be there (a little slack for prices moving while you read).
      const selling = snapshot?.holdings?.find((h) => h.asset === req.sell)
      const have = req.sell === quote ? (selling?.amount ?? 0) : (selling?.amount ?? 0) * price
      if (snapshot?.holdings && have < req.amountUsd * 0.99)
        return {
          refusal: [
            `Only $${have.toFixed(2)} of ${req.sell} in spot`,
            req.sell === quote ? 'Move some from perps first' : 'Pick a smaller amount',
          ],
        }
      const order: SwapOrder = { sell: req.sell, buy: req.buy, amountUsd: req.amountUsd }
      return {
        order: { kind: 'swap', connectionId: conn.id, order, quote },
        ...swapWords(order, { price, quote, venue: conn.venue, mode: conn.mode }),
      }
    }
    if (req.kind === 'transfer') {
      if (!entry || !watch?.transfer)
        return { refusal: ['This app can’t move money from Sōba', 'Approve Sōba on the website'] }
      const { conn } = entry
      const quote = watch.quoteCoin ?? 'USDC'
      const order: TransferOrder = { to: req.to, amountUsd: req.amountUsd }
      return {
        order: { kind: 'transfer', connectionId: conn.id, order },
        ...transferWords(order, { quote, venue: conn.venue, mode: conn.mode }),
      }
    }
    if (req.kind === 'topUp' || req.kind === 'fundMove') {
      if (!entry) return { refusal: ['That app isn’t in this view', 'Switch Real / Demo, or reconnect it'] }
      const { conn } = entry
      const name = walletName(conn)
      const action: FundAction =
        req.kind === 'topUp'
          ? { connectionId: conn.id, kind: 'topup' }
          : { connectionId: conn.id, kind: 'funding', coin: req.coin, amountUsd: req.amountUsd }
      if (req.kind === 'topUp' ? !watch?.topUp : !watch?.moveFromFunding)
        return {
          refusal:
            req.kind === 'topUp'
              ? [`${name} has no demo top-up here`, 'Demo money comes from its Demo Trading']
              : [`${name} can’t move from Funding here`, 'It needs a Real key that may transfer'],
        }
      const plan = PRACTICE_TOP_UP[conn.venue as keyof typeof PRACTICE_TOP_UP]
      const words = fundWords(action, { app: name, topUpUsd: plan?.usd, limit: plan?.limit })
      return {
        order: { kind: 'fund', connectionId: conn.id, action },
        label: words.label,
        confirm: words.confirm,
      }
    }
    if (req.kind === 'placeBet') return this.wordBet(req)
    if (req.kind === 'earn') return this.wordEarn(req)
    if (req.kind === 'sellBet' || req.kind === 'buyBet') {
      const bet = snapshot?.predictions?.find((p) => p.tokenId === req.tokenId)
      if (!bet) return { refusal: ['Holding not found', 'It may have been sold'] }
      const blocked = watch?.executePrediction
        ? checkPredictionAction(bet)
        : ['This connection is read-only', 'Turn on trading on the website']
      if (blocked) return { refusal: blocked }
      const action: PredictionAction =
        req.kind === 'sellBet'
          ? { kind: 'sell', tokenId: bet.tokenId, percent: req.percent }
          : { kind: 'buy', tokenId: bet.tokenId, usd: req.usd }
      return {
        order: { kind: 'prediction', connectionId: req.connectionId, action },
        ...predictionWords(bet, action),
      }
    }
    const position = snapshot?.positions.find((p) => p.instrument === req.instrument && p.side === req.side)
    if (!position) return { refusal: ['Position not found', 'It may have closed'] }
    if (!watch?.execute)
      return { refusal: ['This connection is read-only', 'Approve Sōba on the website to trade'] }
    const target = { instrument: position.instrument, side: position.side }
    const tenth = (v: number) => Math.round(v * 10) / 10
    const action: VenueAction = (() => {
      switch (req.kind) {
        case 'close':
          return { ...target, kind: 'close', percent: req.percent }
        case 'margin':
          return { ...target, kind: 'margin', deltaUsd: req.deltaUsd }
        case 'stop':
          return { ...target, kind: 'stop', distancePct: tenth(req.distancePct) }
        case 'clearStop':
          return { ...target, kind: 'clearStop' }
        case 'target':
          return { ...target, kind: 'target', distancePct: tenth(req.distancePct) }
        case 'clearTarget':
          return { ...target, kind: 'clearTarget' }
        case 'leverage':
          return { ...target, kind: 'leverage', leverage: req.leverage }
      }
    })()
    if ((action.kind === 'target' || action.kind === 'clearTarget') && position.venue !== 'hyperliquid')
      return {
        refusal: [
          `Targets are set on Hyperliquid from Sōba`,
          `Set it in ${VENUES[position.venue].name} for now`,
        ],
      }
    const blocked = checkVenueAction(position, action)
    if (blocked) return { refusal: blocked }
    return {
      order: { kind: 'venue', connectionId: req.connectionId, action },
      ...venueWords(position, action),
    }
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
      rules: this.shortcuts,
      presets: this.prefs.settings.presets,
      readOnly: this.readOnly,
      marketOf: cachedContext,
      account: (connectionId) => this.accountName(connectionId),
      earn: this.earnForLens(),
      moneyOf: (connectionId) => {
        const view = this.fundView(connectionId)
        return { short: view?.readiness.short ?? null, addMoney: view?.routes[0]?.title ?? null }
      },
    })
  }

  /** Keep a checked spoken ticket for its tap; the plugin only ever sees `voice|<id>`. */
  holdVoiceTicket(ticket: VoiceTicket, heard: string): string {
    const { id } = this.tickets.hold(ticket, { heard, ttlMs: VOICE.ticketTtlMs })
    return `${VOICE_PREFIX}${id}`
  }

  /** The tap on a spoken ticket's read-back: used once, and only while fresh. */
  private async executeVoice(actionId: string, timeZone: string | undefined): Promise<Executed> {
    const held = this.tickets.take(actionId.slice(VOICE_PREFIX.length))
    if (!held) {
      return { title: 'Sōba', result: { ok: false, headline: 'That one expired', detail: 'Say it again' } }
    }
    const { ticket, heard } = held
    const extra = { via: 'voice', heard }
    switch (ticket.kind) {
      case 'venue':
        return this.runVenueAction(ticket.connectionId, ticket.action, extra)
      case 'prediction':
        return this.executePrediction(ticket.connectionId, ticket.action, extra)
      case 'bet':
        return this.runBet(ticket.connectionId, ticket.order, extra)
      case 'earn':
        return this.runEarn(ticket.connectionId, ticket.order, extra)
      case 'open':
        return this.runOpen(ticket.connectionId, ticket.order, extra)
      case 'cancel':
        return this.runCancel(ticket.connectionId, ticket.order, extra)
      case 'swap':
        return this.isWallet(ticket.connectionId)
          ? this.startWalletSwap(ticket.connectionId, ticket.order, extra)
          : this.runMove(ticket.connectionId, { kind: 'swap', order: ticket.order }, extra)
      case 'transfer':
        return this.runMove(ticket.connectionId, { kind: 'transfer', order: ticket.order }, extra)
      case 'fund':
        return this.fund(ticket.action, extra)
      case 'walletSend':
        return this.startWalletSend(ticket.connectionId, ticket.send, extra)
      case 'alert':
        return { title: 'Alerts', result: await this.setSpokenAlert(ticket) }
      case 'shortcut':
        return this.execute(ticket.actionId, timeZone)
      case 'rule':
      case 'ruleSwitch':
        return this.saveSpokenRule(ticket)
    }
  }

  /**
   * A spoken phrase that one of the user's shortcuts listens for ("protect
   * all", "lock it in"): its read-back at once, without asking the model. Every
   * position at once re-plans at confirm like the menu's; a coin's action is a
   * proposal like any fired shortcut. Null when no armed phrase matches.
   */
  phraseOutcome(heard: string): VoiceOutcome | null {
    if (this.readOnly) return null
    const words = (text: string) =>
      ` ${text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()} `
    const said = words(heard)
    const s = this.shortcuts.find((x) => x.on && x.when.k === 'phrase' && said.includes(words(x.when.text)))
    if (s?.when.k !== 'phrase') return null
    const now = Date.now()
    s.firedAt = now
    void markShortcutFired(s.id, now, !s.repeat).catch(() => {})
    if (s.do.k === 'bulk') {
      const { card, open } = this.bulkCard(s.do.which)
      const action = card.actions.find((a) => a.id === open)
      if (!open || !action) return { kind: 'refuse', lines: card.body.map((l) => l.text) }
      return {
        kind: 'ticket',
        ticket: { kind: 'shortcut', actionId: open },
        title: s.name,
        label: action.label,
        confirm: action.confirm,
      }
    }
    const coin = s.when.coin?.toUpperCase()
    const price = coin ? this.priceOf(coin) : null
    if (!coin || price === null) return { kind: 'refuse', lines: [`No price for ${coin ?? 'that coin'} now`] }
    const positions = [...this.snapshots.values()]
      .flatMap((x) => x.positions)
      .filter((p) => p.symbol.toUpperCase() === coin)
    const fire: ShortcutFire = {
      shortcut: s,
      key: `${s.id}|${coin}`,
      target: { k: 'coin', coin, price, positions },
    }
    const words2 = fireWords(fire)
    const plan = planProposal(fire, this.proposeContext())
    if (!plan.ok) {
      void this.logShortcut(fire, words2, 'skipped', plan.reason)
      return { kind: 'refuse', lines: [s.name, plan.reason] }
    }
    const id = randomUUID()
    const held: HeldProposal = {
      fire,
      proposal: plan.proposal,
      words: words2,
      cardId: `sc-${id}`,
      expiresAt: now + plan.proposal.ttlMs,
      timer: setTimeout(() => void this.expireProposal(id), plan.proposal.ttlMs),
      telegram: null,
      activityId: null,
      version: 1,
    }
    this.proposals.set(id, held)
    void this.logShortcut(fire, words2, 'proposed', plan.proposal.label, {
      coin: plan.proposal.coin,
      op: plan.proposal.op,
      label: plan.proposal.label,
      cardId: held.cardId,
      expiresAt: held.expiresAt,
    }).then((activityId) => {
      held.activityId = activityId
    })
    return {
      kind: 'ticket',
      ticket: { kind: 'shortcut', actionId: shortcutActionId(id, 1) },
      title: s.name,
      mode: this.mode,
      label: plan.proposal.label,
      confirm: plan.proposal.confirm,
      verb: plan.proposal.verb,
      target: plan.proposal.target,
    }
  }

  /** A shortcut made or switched by voice or Ask, saved on the tap; everything that shows them follows. */
  private async saveSpokenRule(
    ticket: Extract<VoiceTicket, { kind: 'rule' | 'ruleSwitch' }>,
  ): Promise<Executed> {
    const title = 'Shortcuts'
    try {
      if (ticket.kind === 'rule') {
        const made = await createShortcut(this.userId, ticket.rule, 'voice')
        await this.afterShortcutChange()
        return {
          title,
          result: {
            ok: true,
            headline: `Saved “${made.name}”`,
            detail: made.do.k === 'notify' ? 'It tells you when it happens' : 'It asks you each time',
          },
        }
      }
      const updated = await updateShortcut(this.userId, ticket.id, { on: ticket.on })
      if (!updated) return { title, result: { ok: false, headline: 'That shortcut is gone' } }
      await this.afterShortcutChange()
      return { title, result: { ok: true, headline: `“${ticket.name}” is ${ticket.on ? 'on' : 'off'}` } }
    } catch (error) {
      return {
        title,
        result: {
          ok: false,
          headline: error instanceof ShortcutLimitError ? error.message : 'Couldn’t save it',
          detail: 'Try on the website',
        },
      }
    }
  }

  private async afterShortcutChange(): Promise<void> {
    await this.shortcutsChanged()
    hub.publishShortcuts(this.userId)
    shortcutEvents.emit('changed', this.userId)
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

  /**
   * An order's own fills, from the streams (Hyperliquid reports each with its
   * closed P/L and fee moments after the order): waits up to `waitMs` for
   * fills covering `size`, then returns whatever arrived.
   */
  private async ownFills(
    connectionId: string,
    orderId: string | undefined,
    size: number | undefined,
    waitMs: number,
  ): Promise<Fill[]> {
    if (!orderId) return []
    const deadline = Date.now() + waitMs
    for (;;) {
      const fills = this.recentFills.filter((f) => f.connectionId === connectionId && f.orderId === orderId)
      const got = fills.reduce((sum, f) => sum + f.size, 0)
      if ((size !== undefined && (got > size || sameQty(got, size))) || Date.now() >= deadline) return fills
      await new Promise((resolve) => setTimeout(resolve, FILL_POLL_MS))
    }
  }

  /** An order being sent: fills on this account wait for it to return (and name its id) first. */
  private sending<T>(connectionId: string, order: Promise<T>): Promise<T> {
    const set = this.inFlight.get(connectionId) ?? new Set<Promise<unknown>>()
    this.inFlight.set(connectionId, set)
    set.add(order)
    const done = () => {
      set.delete(order)
      if (set.size === 0) this.inFlight.delete(connectionId)
    }
    order.then(done, done)
    return order
  }

  /**
   * The order's id, kept the moment the app answers (before any late-answer
   * handling), so its own fill is known as Sōba's and never notified twice.
   */
  private remembered<T extends ActionResult>(connectionId: string, result: T): T {
    this.rememberOrder(connectionId, result.venueRef)
    return result
  }

  private rememberOrder(connectionId: string, venueRef: string | undefined): void {
    if (!venueRef) return
    this.ownOrders.push(`${connectionId}:${venueRef}`)
    if (this.ownOrders.length > OWN_ORDERS_KEPT) this.ownOrders.shift()
  }

  /**
   * A money send through the desk (`money/`): its Activity row first, the
   * app's answer within 10 s or Unknown, the follow-up in `after`, and the
   * Telegram receipt when it answered in time (a late one reaches the user
   * where they are, from the desk).
   */
  private async sendMoney(input: {
    conn: { id: string; venue: VenueId; mode: Mode }
    title: string
    target?: string
    kind: string
    label: string
    instrument?: string
    clientRef?: string
    detail: Record<string, unknown>
    send: () => Promise<ActionResult>
    after?: (result: ActionResult) => Promise<Record<string, unknown> | undefined>
    evidence?: MoneyJob['evidence']
    /** A second line for the Telegram receipt (the market's name); `false` sends none. */
    receipt?: string | false
  }): Promise<Executed> {
    // Shared Binance Demo: one account for every visitor, so a coin someone else is trading there
    // is theirs until they've been away a while (`try/shared-holds.ts`).
    const shared = sharedHouseLogin(this.watches.get(input.conn.id)?.conn.meta ?? {})
    if (shared && input.instrument && claimSharedCoin(shared, input.instrument, this.userId))
      return {
        title: input.title,
        result: {
          ok: false,
          headline: `Someone's trading ${input.instrument} on shared Binance`,
          detail: 'Pick another coin, or use Hyperliquid',
        },
      }
    const done = await this.money.run({
      conn: input.conn,
      app: input.title,
      kind: input.kind,
      label: input.label,
      instrument: input.instrument,
      clientRef: input.clientRef ?? newClientRef(),
      detail: input.detail,
      // An app's "not enough money" is said as Sōba says it, with the fix.
      send: async () => {
        const result = SPENDING_KINDS.has(input.kind)
          ? this.inPlainWords(input.conn.id, await input.send())
          : await input.send()
        this.notApproved(input.conn.id, result)
        return result
      },
      after: input.after,
      evidence: input.evidence,
    })
    if (done.state !== 'unknown' && input.receipt !== false) {
      const r = done.result
      void telegramNotice(this.userId, 'receipt', {
        title: r.ok ? input.title : `${input.title}: not done`,
        text: [[r.headline, r.detail].filter(Boolean).join(' · '), input.receipt ?? ''].filter(Boolean),
      })
    }
    return {
      result: done.result,
      state: done.state,
      title: input.title,
      target: input.target,
      mode: input.conn.mode,
      ...(done.record ? { record: done.record } : { unsaved: true }),
    }
  }

  /** A coin's position on one account now, signed (long positive), in the coin. */
  private heldSize(connectionId: string, coin: string): number {
    const positions = this.snapshots.get(connectionId)?.positions ?? []
    return positions
      .filter((p) => p.symbol === coin)
      .reduce((sum, p) => sum + (p.side === 'long' ? p.size : -p.size), 0)
  }

  /** The side held in a coin on one account, if any. */
  private heldSide(connectionId: string, coin: string): 'long' | 'short' | undefined {
    const held = this.heldSize(connectionId, coin)
    return held > 0 ? 'long' : held < 0 ? 'short' : undefined
  }

  /** The coin (or market) a money action is on: an Unknown there holds new actions on it. */
  private coinOf(order: TradeOrder): string | undefined {
    switch (order.kind) {
      case 'open':
      case 'cancel':
        return order.order.symbol
      case 'venue':
        return (
          this.snapshots
            .get(order.connectionId)
            ?.positions.find((p) => p.instrument === order.action.instrument)?.symbol ??
          order.action.instrument
        )
      case 'bet':
        return order.order.tokenId
      case 'prediction':
        return order.action.tokenId
      default:
        return undefined
    }
  }

  /**
   * What the account shows about one of Sōba's sends, for an Unknown: the
   * order by Sōba's id (when the app can look it up), and the position before
   * and now. `sent` is signed like the position.
   */
  private orderEvidence(
    connectionId: string,
    coin: string,
    clientRef: string,
    before: number,
    sent?: number,
  ) {
    return async (sentAt: number) => {
      const watch = this.watches.get(connectionId)?.watch
      if (!watch) return null
      await watch.refresh().catch(() => {})
      const order = await watch.findOrder?.(clientRef, coin, sentAt).catch(() => null)
      return {
        ...(order ? { order } : {}),
        position: { before, now: this.heldSize(connectionId, coin) },
        ...(sent ? { sent } : {}),
      }
    }
  }

  /** A Telegram receipt for an answer that came in time (the user's receipt setting decides). */
  private receipt(title: string, result: ActionResult): void {
    void telegramNotice(this.userId, 'receipt', {
      title: result.ok ? title : `${title}: not done`,
      text: [[result.headline, result.detail].filter(Boolean).join(' · ')],
    })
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
    const [rows, mode, contacts, prefs, watchlist, calls, shortcuts] = await Promise.all([
      liveConnections(this.userId),
      getViewMode(this.userId),
      listContacts(this.userId),
      getAlertPrefs(this.userId),
      this.readOnly ? Promise.resolve([]) : listWatchlist(this.userId),
      this.readOnly ? Promise.resolve([]) : armedCalls(this.userId),
      this.readOnly ? Promise.resolve([]) : listShortcuts(this.userId).catch(() => this.shortcuts),
    ])
    const all = rows.filter((c) => supportsNetwork(c.venue, c.mode))
    await Promise.all(
      all
        .filter((c) => VENUES[c.venue].kind === 'wallet')
        .map(async (c) => this.walletReady.set(c.id, await walletSessionReady(c).catch(() => false))),
    )
    this.contacts = contacts
    if (!this.running) return
    this.setPrefs(prefs)
    this.watchlist = watchlist
    this.calls = calls
    // A rule's last firing comes from the database (it stands in for the memory after a restart).
    this.shortcuts = shortcuts
    this.syncWatchFeeds()
    this.syncShortcutTimer()
    const modeChanged = mode !== this.mode
    const membershipChanged =
      all
        .filter((c) => c.mode === mode)
        .some((c) => {
          const current = this.watches.get(c.id)
          return !current || fingerprint(current.conn) !== fingerprint(c)
        }) || [...this.watches.keys()].some((id) => !all.some((c) => c.id === id && c.mode === mode))
    if (modeChanged || membershipChanged) this.resetEarn()
    this.mode = mode
    this.connections = all.filter((c) => c.mode === mode && supportsNetwork(c.venue, c.mode))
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
        regionBlocked: conn.meta.regionBlocked === true,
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
      // A Try visitor's lent login opens with the house's key, read here on the server only.
      const lent = conn.meta.house as { user?: string; connection?: string } | undefined
      const secret =
        lent?.user && lent.connection
          ? await houseSecret({ user: lent.user, connection: lent.connection })
          : conn.secretId
            ? await readSecret(this.userId, conn.secretId)
            : null
      const watch = openWatch(
        conn,
        secret,
        {
          onSnapshot: (snapshot) => this.onSnapshot(conn.id, snapshot),
          onAuthenticated: (at) => {
            const current = this.watches.get(conn.id)?.conn
            if (!current || current.secretId !== conn.secretId) return
            if (conn.venue === 'okx') current.meta.lastPrivateUseAt = at
            const h = this.health.get(conn.id)
            if (h?.regionBlocked) {
              h.regionBlocked = false
              current.meta.regionBlocked = false
              void mergeConnectionMeta(conn.id, { regionBlocked: false }).catch(() => {})
            }
          },
          onError: (message) => this.onError(conn, message),
          onFill: (fill) => void this.onFill(conn, fill),
        },
        { priority: this.priority() },
      )
      if (!watch) {
        const name = walletName(conn)
        this.onError(conn, secret ? `Sōba can’t read ${name} yet` : `The key is missing. Reconnect ${name}`)
      }
      return watch
    } catch (error) {
      this.onError(conn, `Couldn’t start: ${String(error).slice(0, 200)}`)
      return null
    }
  }

  private invalidateProtection(connectionId: string, instrument: string, side: Position['side']): void {
    this.protectionChangedAt.set(`${connectionId}:${instrument}:${side}`, Date.now())
    const snapshot = this.snapshots.get(connectionId)
    if (snapshot) {
      snapshot.positions = snapshot.positions.map((p) =>
        p.instrument === instrument && p.side === side ? { ...p, protectionBeforeLiquidation: undefined } : p,
      )
      this.scheduleDeckPush()
    }
  }

  private onSnapshot(connectionId: string, snapshot: AccountSnapshot): void {
    if (!this.watches.has(connectionId) && !this.health.has(connectionId)) return
    if (snapshot.connectionId !== connectionId) return
    snapshot = withProtection(
      snapshot,
      (p) => this.protectionChangedAt.get(`${connectionId}:${p.instrument}:${p.side}`) ?? 0,
    )
    this.snapshots.set(connectionId, snapshot)
    // A stop or target fires as an ordinary fill: remember them while they wait, to name it then.
    for (const order of snapshot.orders ?? []) {
      // Only protective ones: an opening stop order that fills opens a position, it closes nothing.
      if ((order.kind !== 'stop' && order.kind !== 'target') || !order.reduceOnly) continue
      this.triggers.delete(`${connectionId}:${order.orderId}`)
      this.triggers.set(`${connectionId}:${order.orderId}`, order)
      if (this.triggers.size > TRIGGERS_KEPT) this.triggers.delete(this.triggers.keys().next().value!)
    }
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
    this.runShortcuts()
    this.scheduleDeckPush()
    this.schedulePortfolio()
  }

  private onError(conn: ConnectionRow, message: string): void {
    console.warn(`[live] ${conn.venue} ${conn.id}: ${message}`)
    const h = this.health.get(conn.id)
    if (!h) return
    if (geographicRefusal(message)) {
      h.regionBlocked = true
      void mergeConnectionMeta(conn.id, { regionBlocked: true }).catch(() => {})
    }
    h.lastErrorAt = Date.now()
    h.lastError = plainReason(walletName(conn), message)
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

  /**
   * A fill on the closing side, after which the coin is no longer held on this
   * app: if a call was copied there, its result card goes to Telegram, once.
   */
  private async callResult(conn: ConnectionRow, fill: Fill): Promise<void> {
    // The position read catches up with the fill first.
    await new Promise((resolve) => setTimeout(resolve, CALL_RESULT_WAIT_MS))
    if (this.snapshots.get(conn.id)?.positions.some((p) => p.symbol === fill.market)) return
    const closes = fill.side === 'sell' ? 'long' : 'short'
    const claimed = await claimCallResult(this.userId, conn.id, fill.market, closes).catch(() => null)
    if (!claimed) return
    await sendCallResult({
      userId: this.userId,
      call: claimed.call,
      exit: fill.price,
      leverage: copyLeverage(claimed.call, this.prefs.settings.presets),
      copiedAt: claimed.copiedAt,
    })
  }

  /** Fills from anywhere (the venue's app, a bot, Sōba): Sōba's own already have a receipt. */
  /** Whether a fill is one of this person's own orders (waiting for one still in flight, whose id isn't known yet). */
  private async ownFill(conn: ConnectionRow, fill: Fill): Promise<boolean> {
    if (!fill.orderId) return false
    const key = `${conn.id}:${fill.orderId}`
    if (this.ownOrders.includes(key)) return true
    const pending = [...(this.inFlight.get(conn.id) ?? [])]
    if (pending.length)
      await Promise.race([
        Promise.allSettled(pending),
        new Promise((resolve) => setTimeout(resolve, IN_FLIGHT_WAIT_MS)),
      ])
    return this.ownOrders.includes(key)
  }

  private async onFill(conn: ConnectionRow, fill: Fill): Promise<void> {
    if (fill.connectionId !== conn.id) return
    // A shared login (the house's Binance Demo: one exchange account lent to every visitor at
    // once) reports everyone's fills. Only this person's own orders are theirs to hear about.
    if (sharedHouseLogin(conn.meta) && !(await this.ownFill(conn, fill))) return
    // Closing a trade copied from a Telegram call: its result card there.
    if (!fill.outcome && !this.readOnly) void this.callResult(conn, fill)
    this.recentFills.push(fill)
    if (this.recentFills.length > RECENT_FILLS_KEPT) this.recentFills.shift()
    // "Order filled" rules count Sōba's own orders too (open, then set the stop).
    this.shortcutsOnFill(conn, fill)
    // Liquidated: never one of Sōba's orders, and the most serious news there is.
    if (fill.liquidated) {
      await this.triggerHit(conn, fill, 'liquidation', fill.price)
      return
    }
    // One of Sōba's own orders still in flight may be this fill (its id isn't known yet): wait for it,
    // so Sōba's own trade is never called "outside Soba" or logged twice.
    const pending = [...(this.inFlight.get(conn.id) ?? [])]
    if (pending.length)
      await Promise.race([
        Promise.allSettled(pending),
        new Promise((resolve) => setTimeout(resolve, IN_FLIGHT_WAIT_MS)),
      ])
    // A stop or target firing (even one Sōba set) changed the wearer's money: its own frame.
    const trigger = fill.orderId ? this.triggers.get(`${conn.id}:${fill.orderId}`) : undefined
    if (trigger && firedTrigger(fill, trigger)) {
      if (trigger.kind === 'stop')
        this.invalidateProtection(conn.id, trigger.instrument, trigger.side === 'sell' ? 'long' : 'short')
      await this.triggerHit(
        conn,
        fill,
        trigger.kind === 'stop' ? 'stop' : 'target',
        trigger.triggerPrice ?? fill.price,
      )
      return
    }
    if (fill.orderId && this.ownOrders.includes(`${conn.id}:${fill.orderId}`)) return
    const ours = this.ownPredictionTrades.some(
      (t) =>
        t.connectionId === conn.id &&
        t.tokenId === fill.tokenId &&
        t.side === fill.side &&
        Math.abs(fill.at - t.at) < OWN_TRADE_MATCH_MS,
    )
    if (ours) return
    const verb = fill.side === 'buy' ? 'Bought' : 'Sold'
    const summary = fill.outcome
      ? `${verb} ${formatQty(fill.size)} ${fill.outcome} at ${formatCents(fill.price)} · ${fill.market}`
      : // Five significant figures as the venue quotes it ($1,646.1, $58,498), never an average's long tail.
        `${verb} ${formatQty(fill.size)} ${fill.market} at $${formatMarketPrice(fill.price)}${
          fill.valueUsd ? ` · ${formatUsd(fill.valueUsd)}` : ''
        }`
    const words = fillWords(fill)
    await this.log({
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
      // Every fill goes to the lens as a `fill:` frame: the lens batches a burst into one
      // ("3 ETH fills · last 2m"), shows it only after two idle seconds, at most once a minute.
      const coin = fill.outcome ? 'bet' : fill.market
      // What it did to the position, in dollars (round 3): "ETH long reduced outside Soba".
      this.notify(
        {
          title: 'Order filled',
          mode: conn.mode,
          lines: words,
          summary,
          replaces: `fill:${conn.id}`,
          about: {
            symbol: fill.outcome ? undefined : fill.market,
            venue: conn.venue,
            tone: fill.side === 'buy' ? 'up' : 'down',
          },
        },
        {
          telegram: false,
          card: {
            id: `fill:${conn.id}:${fill.fillId}`,
            subject: coin,
            fill: { coin, side: fill.side, size: fill.size, valueUsd: fill.valueUsd },
          },
        },
      )
    }
    if (!this.readOnly) {
      void telegramNotice(this.userId, 'receipt', {
        title: `${walletName(conn)}: filled`,
        text: [summary],
      })
    }
  }

  /**
   * A stop or target fired, or the venue liquidated a position: the wearer's
   * money changed without a tap, so it gets its own frame at risk priority.
   */
  private async triggerHit(
    conn: ConnectionRow,
    fill: Fill,
    kind: 'stop' | 'target' | 'liquidation',
    at: number,
  ): Promise<void> {
    const side = fill.positionSide ?? (fill.side === 'buy' ? 'short' : 'long')
    const pnl = fill.closedPnlUsd !== undefined ? fill.closedPnlUsd - (fill.feeUsd ?? 0) : null
    const money = pnl !== null ? `P/L ${signedUsd(pnl)}` : formatUsd(fill.size * fill.price)
    const what = kind === 'liquidation' ? 'liquidated' : `${kind} hit`
    const title = kind === 'liquidation' ? 'Liquidated' : kind === 'stop' ? 'Stop hit' : 'Target hit'
    const lines = [
      fitFirst([
        `${fill.market} ${side} ${what} at $${formatUsdPrice(at)}`,
        `${fill.market} ${what} at $${formatUsdPrice(at)}`,
      ]),
      fitFirst([
        `${exactQty(fill.size)} ${fill.market} closed ${GLYPH.dot} ${money}`,
        `${exactQty(fill.size)} closed ${GLYPH.dot} ${money}`,
      ]),
    ]
    const summary = `${lines[0]}: ${lines[1]}`
    await this.log({
      userId: this.userId,
      connectionId: conn.id,
      venue: conn.venue,
      mode: conn.mode,
      kind: 'fill',
      status: 'done',
      summary,
      detail: { fill, trigger: kind, triggerPrice: at, side, ...(pnl !== null ? { pnlUsd: pnl } : {}) },
    }).catch(() => {})
    hub.publishActivity(this.userId)
    if (!this.readOnly && (kind !== 'target' || this.prefs.settings.alerts.fills.on))
      this.notify(
        {
          title,
          mode: conn.mode,
          lines,
          summary,
          icon: 'warning',
          about: { symbol: fill.market, venue: conn.venue, tone: kind === 'target' ? 'up' : 'down' },
        },
        { telegram: true, card: { id: `hit:${conn.id}:${fill.fillId}`, subject: fill.market } },
      )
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
    await this.log({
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
    // "Wallet move · LIVE": what moved, then the wallet and network.
    const [what = '', ...rest] = words.lines
    this.notify({
      title: 'Wallet move',
      mode: conn.mode,
      lines: [what, [...rest, this.accountName(conn.id)].filter(Boolean).join(` ${GLYPH.dot} `)],
      summary: words.summary,
    })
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
    this.resetEarn()
    this.syncShortcutTimer()
    // Nothing can run a proposal with the streams stopped: they end as expired.
    for (const id of [...this.proposals.keys()]) void this.expireProposal(id)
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

/** What Ask Sōba says back: an answer, a reason it can't, or a ticket waiting for its confirm. */
export type AskReply =
  /** topic and connectionId let a surface add its own button or picture (Add money, Telegram's Today). */
  | { kind: 'answer'; lines: string[]; topic?: AnswerTopic; connectionId?: string; help?: HelpTopic }
  | { kind: 'refuse'; lines: string[] }
  | { kind: 'ticket'; ticket: TicketView }

/** What a stream depends on: changing the key or venue settings restarts it. */
function fingerprint(conn: ConnectionRow): string {
  const {
    agentCheck: _agent,
    keyExpiresAt: _expiry,
    lastPrivateUseAt: _use,
    tradingPaused: _pause,
    regionBlocked: _region,
    ...binding
  } = conn.meta
  return `${conn.secretId ?? ''}|${JSON.stringify(binding)}`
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

/**
 * The coins a swap offers on one login: the popular ones it lists, then
 * whatever it already holds (so anything held can be sold), at most 16.
 */
/**
 * A wallet on the swap page: the networks it swaps on (each with its own quote
 * coin and coins), why swaps are off when they are, and where it receives.
 */
function walletSpotInfo(conn: ConnectionRow): Pick<PortfolioConnection, 'spot' | 'receive'> {
  const networks = walletSwapNetworks(conn)
  const off = walletSwapsOff(conn)
  const approved = Array.isArray(conn.meta.chains) ? (conn.meta.chains as string[]) : []
  const receive =
    conn.venue === 'gram'
      ? {
          address: friendlyTon(conn.accountRef, conn.mode),
          networks: [
            { key: TON_NETWORK, name: conn.mode === 'test' ? 'TON testnet' : 'TON', coins: ['TON'] },
          ],
        }
      : {
          address: conn.accountRef,
          networks: walletChains(conn.mode)
            .filter((c) => approved.includes(caip(c)))
            .map((c) => ({ key: c.key, name: c.name, coins: [c.native, ...c.tokens.map((t) => t.symbol)] })),
        }
  const coins = [...new Set(networks.flatMap((n) => n.coins))]
  return {
    spot: {
      quote: networks[0]?.quote ?? walletQuoteCoin(conn),
      coins,
      networks,
      ...(off ? { off } : {}),
    },
    ...(conn.accountRef && !conn.accountRef.startsWith('pending') ? { receive } : {}),
  }
}

function offeredCoins(watch: VenueWatch, snapshot: AccountSnapshot | undefined): string[] {
  const quote = watch.quoteCoin ?? 'USDC'
  const listed = watch.swapCoins?.()
  const popular = SWAP.coins.filter((c) => !listed || listed.includes(c))
  const held = (snapshot?.holdings ?? [])
    .map((h) => h.asset)
    .filter((a) => a !== quote && (!listed || listed.includes(a)))
  return [...new Set([...popular, ...held])].slice(0, 16)
}

/** How long a swap read-back's price is reused before it is read again. */
const SPOT_QUOTE_MS = 30_000
/** How long a wallet's quoted rate is reused (each is a real quote). */
const WALLET_QUOTE_MS = 15_000
/** How long a spot chart answer is reused. */
const SPOT_CHART_MS = 60_000

export function liveFor(userId: string): UserLive {
  let live = registry.get(userId)
  if (!live) {
    live = new UserLive(userId)
    registry.set(userId, live)
  }
  return live
}

/** Every user's sends a restart cut off, each checked by that user's engine. */
export async function recheckCutOffSends(): Promise<void> {
  const rows = await unsettledRows()
  const byUser = new Map<string, typeof rows>()
  for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row])
  for (const [userId, list] of byUser) void liveFor(userId).recheckSends(list)
  if (rows.length) console.log(`[money] checking ${rows.length} send(s) a restart cut off`)
}

/** The user's engine if one exists, without creating it. */
export function peekLive(userId: string): UserLive | undefined {
  return registry.get(userId)
}

/** A user deleted (a sandbox guest's hour is up, or they signed up): stop and forget their engine. */
export function dropLive(userId: string): void {
  registry.get(userId)?.dispose()
  registry.delete(userId)
}
