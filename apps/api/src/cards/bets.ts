import {
  BETS,
  type BetEvent,
  type BetMarket,
  type BetOutcome,
  type BetQuote,
  type Card,
  type CardAction,
  type CardLine,
  GLYPH,
  PRESET_CHOICES,
} from '@soba/core'
import { formatCents } from '@soba/glass-format'
import { sealTerms } from '../trade/terms'
import type { BetOrder } from '../venues/types'
import { exactCents, formatShares, formatUsd } from './numbers'
import { cutLine, questionLines } from './predictions'

/**
 * New bets on any open Polymarket market (plan R4-4): what the read-back says
 * on the lens, the website ticket and after a spoken "bet $10 on yes"; and the
 * lens's Bet Yes / Bet No on watched and trending markets.
 */

/** Shares are bought in hundredths; never more than the dollars pay for. */
export const floorShares = (shares: number) => Math.floor(shares * 100) / 100

/** A read-back holds four lines (the lens's own limit). */
const READ_BACK_LINES = 4

/**
 * How a market is named: a many-outcome event as "Fed decision in December? ·
 * 25 bps cut" (the event, then this market's label), else its own question.
 */
export function betName(event: BetEvent, market: BetMarket): string {
  return market.label ? `${event.title} ${GLYPH.dot} ${market.label}` : market.question
}

/** The question in at most two lens lines: the second cut with "..." when it runs on. */
export function betHead(question: string): CardLine[] {
  const q = questionLines(question)
  const lines = q.length > 2 ? [q[0]!, cutLine(q.slice(1).join(' '))] : q
  return lines.map((text) => ({ text, tone: 'bright' }))
}

/** The question, what it buys, then where: the venue gets its own line when there's room, else joins the last. */
function readBack(head: CardLine[], terms: string[], venue: string): CardLine[] {
  const lines = terms.map((text): CardLine => ({ text, tone: 'normal' }))
  if (head.length + lines.length + 1 <= READ_BACK_LINES)
    return [...head, ...lines, { text: venue, tone: 'dim' }]
  const last = lines.pop()
  const joined: CardLine = { text: `${last?.text ?? ''} ${GLYPH.dot} ${venue}`, tone: 'normal' }
  return [...head, ...lines, joined].slice(0, READ_BACK_LINES)
}

/** Why a market can't take a bet now, in two short lines, or null when it can. */
export function betRefusal(market: BetMarket): string[] | null {
  if (market.closed) return ['That market has closed', 'Pick another one']
  if (!market.acceptingOrders) return ['Polymarket paused this market', 'Try again in a moment']
  return null
}

/**
 * A limit bet's shares at its price, or why it can't be placed: the price on
 * the market's own step, inside (0, 1), and at least Polymarket's smallest size.
 */
export function limitShares(
  market: BetMarket,
  usd: number,
  price: number,
): { shares: number } | { refusal: string[] } {
  const steps = price / market.tick
  if (price < market.tick || price > 1 - market.tick || Math.abs(steps - Math.round(steps)) > 1e-6)
    return { refusal: [`Pick a price in ${exactCents(market.tick)} steps`, 'Between 0¢ and 100¢'] }
  const shares = floorShares(usd / price)
  if (shares < market.minShares)
    return {
      refusal: [
        `Polymarket's smallest bet here is ${market.minShares} shares`,
        `That's $${Math.ceil(market.minShares * price * 100) / 100} at ${exactCents(price)}`,
      ],
    }
  return { shares }
}

/** "Bet $10 on Yes" and its read-back: the question, what it buys, what it pays, where. */
export function betWords(
  order: BetOrder,
  quote: BetQuote | null,
  /** "Polymarket", or "Polymarket · …4f2a" when there are two accounts there. */
  account: string,
): Pick<CardAction, 'label' | 'confirm' | 'verb' | 'summary'> {
  const head = betHead(order.question)
  if (order.limitPrice !== undefined && order.shares !== undefined) {
    const at = exactCents(order.limitPrice)
    return {
      label: `Bet $${order.usd} on ${order.outcome} at ${at}`,
      summary: `Bet ${formatShares(order.shares)} ${order.outcome} at ${at}`,
      verb: 'send',
      confirm: readBack(
        head,
        [
          `${formatShares(order.shares)} ${order.outcome} at ${at} ${GLYPH.dot} waits to fill`,
          `Pays ${formatUsd(order.shares)} if ${order.outcome}`,
        ],
        account,
      ),
    }
  }
  const shares = quote ? `~${formatShares(quote.shares)} shares` : 'shares'
  return {
    label: `Bet $${order.usd} on ${order.outcome}`,
    summary: `Bet $${order.usd} ${order.outcome} ${GLYPH.dot} ${shares}`,
    verb: 'send',
    confirm: readBack(
      head,
      [
        `Bet $${order.usd} on ${order.outcome} ${GLYPH.dot} ${shares}`,
        ...(quote ? [`~${formatCents(quote.avgPrice)} each, pays ~${formatUsd(quote.shares)}`] : []),
      ],
      account,
    ),
  }
}

// ── The lens: Bet Yes / Bet No on watched and trending markets ──────────────

/** "bet|<connection>|<outcome token>|<dollars>": opaque to the plugin, checked again on the tap. */
export function encodeBet(connectionId: string, tokenId: string, usd: number): string {
  return `bet|${connectionId}|${tokenId}|${usd}`
}

/** Only the preset bet sizes decode; anything else (tampered, stale) is refused. */
export function decodeBet(id: string): { connectionId: string; tokenId: string; usd: number } | null {
  const parts = id.split('|')
  if (parts.length !== 4 || parts[0] !== 'bet') return null
  const [, connectionId, tokenId, raw] = parts as [string, string, string, string]
  const usd = Number(raw)
  if (!connectionId || !/^\d{1,90}$/.test(tokenId)) return null
  if (!(PRESET_CHOICES.buyMoreUsd as readonly number[]).includes(usd)) return null
  return { connectionId, tokenId, usd }
}

/** What a lens bet's review promised: the event (to find the market again) and the price it showed. */
export function betReviewTerms(slug: string, price: number): string {
  return JSON.stringify({ s: slug, p: price })
}

export function readBetReview(body: string | null): { slug: string; price: number } | null {
  if (!body) return null
  try {
    const t = JSON.parse(body) as { s?: unknown; p?: unknown }
    return typeof t.s === 'string' && typeof t.p === 'number' ? { slug: t.s, price: t.p } : null
  } catch {
    return null
  }
}

/** Did the price rise past what the review allows (5% of it, at least 1¢)? */
export function betPriceMoved(reviewed: number, now: number): boolean {
  return now > reviewed + Math.max(BETS.priceMoveMin, reviewed * BETS.priceMoveShare)
}

/** A title cut between words to fit, with "…" when it runs on. */
function shortTitle(title: string, max: number): string {
  if (title.length <= max) return title
  let out = ''
  for (const word of title.split(/\s+/)) {
    if (`${out} ${word}`.trim().length > max - 1) break
    out = `${out} ${word}`.trim()
  }
  return `${out || title.slice(0, max - 1)}…`
}

/**
 * One lens bet on an outcome: worded from its buy price now (the order book's
 * best ask), with that price sealed into its terms so the tap sends only while
 * the market still costs about what the review said.
 */
export function betAction(input: {
  connectionId: string
  event: BetEvent
  market: BetMarket
  outcome: BetOutcome
  usd: number
  account: string
  /** The trending card names the event on each action. */
  named?: boolean
}): CardAction {
  const { event, market, outcome, usd } = input
  const price = outcome.buy ?? outcome.price
  const order: BetOrder = {
    slug: event.slug,
    question: betName(event, market),
    outcome: outcome.name,
    tokenId: outcome.tokenId,
    usd,
    tick: market.tick,
    minShares: market.minShares,
    negRisk: market.negRisk,
    worstPrice: price,
  }
  const id = encodeBet(input.connectionId, outcome.tokenId, usd)
  const words = betWords(order, { shares: usd / price, avgPrice: price, worstPrice: price }, input.account)
  const lead = `Bet $${usd} ${outcome.name}`
  const label = input.named
    ? `${lead} ${GLYPH.dot} ${shortTitle(event.title, 48 - lead.length - 3)}`
    : `${lead} ${formatCents(price)}`
  return { id, ...words, label, terms: sealTerms(id, betReviewTerms(event.slug, price)) }
}

/** Words that never tell two markets or sides apart. */
const FILLER = new Set([
  'the',
  'a',
  'an',
  'on',
  'for',
  'to',
  'will',
  'in',
  'of',
  'by',
  'be',
  'bet',
  'win',
  'wins',
  'market',
])

/** What people say for the words Polymarket's rate markets use ("cut" is a "decrease"). */
const SAID_AS: Record<string, string> = {
  cut: 'decrease',
  cuts: 'decrease',
  lower: 'decrease',
  hike: 'increase',
  hikes: 'increase',
  raise: 'increase',
}

const wordsOf = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1 && !FILLER.has(w))
      .map((w) => SAID_AS[w] ?? w),
  )

const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length

/** Search results a spoken bet weighs (Polymarket's top ones). */
const SPOKEN_EVENTS = 5

/**
 * The event a spoken bet means: of Polymarket's top results for the words,
 * the one whose title and market names share the most of them (Polymarket's
 * order breaks a tie).
 */
export function pickSpokenEvent(events: BetEvent[], said: string): BetEvent | null {
  const want = wordsOf(said)
  return (
    events.slice(0, SPOKEN_EVENTS).reduce<{ e: BetEvent; score: number } | null>((best, e) => {
      const words = wordsOf([e.title, ...e.markets.map((m) => m.label ?? '')].join(' '))
      const score = shared(want, words)
      return best && best.score >= score ? best : { e, score }
    }, null)?.e ?? null
  )
}

/**
 * A spoken bet's market and outcome inside the event found for it. "Yes" or
 * "No": the market whose name shares the most words with what they said (the
 * leading one when nothing stands out). A named side ("Lakers", "Trump"): the
 * outcome with that name, or the market named after it (its Yes). A watched
 * market stays that market. Null when the side said isn't there.
 */
export function pickSpokenBet(
  event: BetEvent,
  side: string,
  said: string,
  watchedToken?: string,
): { market: BetMarket; tokenId: string } | null {
  const lower = side.trim().toLowerCase()
  const yesNo = lower === 'yes' || lower === 'no'
  const sideWords = wordsOf(side)
  const byName = (m: BetMarket) =>
    yesNo
      ? m.outcomes.find((o) => o.name.toLowerCase() === lower)
      : m.outcomes.find((o) => shared(sideWords, wordsOf(o.name)) > 0)
  if (watchedToken) {
    const market = event.markets.find((m) => m.outcomes.some((o) => o.tokenId === watchedToken))
    const outcome = market && byName(market)
    return market && outcome ? { market, tokenId: outcome.tokenId } : null
  }
  if (!yesNo) {
    // A side named on an outcome (two teams), else a market named after it (one per candidate).
    for (const m of event.markets) {
      const outcome = byName(m)
      if (outcome) return { market: m, tokenId: outcome.tokenId }
    }
    const named = event.markets
      .map((m) => ({ m, score: shared(sideWords, wordsOf(m.label ?? m.question)) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)[0]?.m
    const yes = named?.outcomes.find((o) => o.name === 'Yes')
    return named && yes ? { market: named, tokenId: yes.tokenId } : null
  }
  const want = wordsOf(said)
  // Markets come likeliest (or busiest) first: on a tie, the earlier one wins.
  const market = event.markets.reduce<{ m: BetMarket; score: number } | null>((best, m) => {
    const score = shared(want, wordsOf(m.label ?? m.question))
    return best && best.score >= score ? best : { m, score }
  }, null)?.m
  const outcome = market && byName(market)
  return market && outcome ? { market, tokenId: outcome.tokenId } : null
}

/** Events on the Trending card (each offers Bet Yes and Bet No on its leading market). */
export const TRENDING_ON_LENS = 3
/** The chances a trending market's lead must sit between to make the card. */
const TRENDING_IN_PLAY = { min: 0.03, max: 0.97 } as const

/**
 * Polymarket's busiest open events on one card: each event's leading
 * outcome and its chance, one line each; Bet Yes / Bet No on each when a
 * Polymarket account here can bet.
 */
export function trendingBetsCard(
  events: BetEvent[],
  actionsFor: (event: BetEvent, market: BetMarket) => CardAction[],
  now = Date.now(),
): Card | null {
  // Only markets still in play: a 99% favourite isn't a bet worth a glance.
  const inPlay = (p: number | undefined) =>
    p !== undefined && p >= TRENDING_IN_PLAY.min && p <= TRENDING_IN_PLAY.max
  const shown = events
    .filter(
      (e) =>
        e.markets[0]?.acceptingOrders &&
        e.markets[0].outcomes.length === 2 &&
        inPlay(e.markets[0].outcomes[0]?.price),
    )
    .slice(0, TRENDING_ON_LENS)
  if (!shown.length) return null
  return {
    id: 'bets:trending',
    kind: 'watch',
    title: 'Trending bets',
    asOf: now,
    body: shown.map((e, i): CardLine => {
      const m = e.markets[0]!
      const chance = `${Math.min(99, Math.max(1, Math.round(m.outcomes[0]!.price * 100)))}%`
      const what = e.markets.length > 1 && m.label ? `${shortTitle(e.title, 18)} ${m.label}` : e.title
      return { text: `${chance.padStart(4)} ${shortTitle(what, 34)}`, tone: i === 0 ? 'bright' : 'normal' }
    }),
    actions: shown.flatMap((e) => actionsFor(e, e.markets[0]!)).slice(0, 8),
  }
}
