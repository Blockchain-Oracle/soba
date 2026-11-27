import {
  type CardLine,
  describeWhen,
  GLYPH,
  type LensIcon,
  MARKET_KINDS,
  SHORTCUTS,
  type Shortcut,
  shortcutIcon,
} from '@soba/core'
import { formatCents, formatQty, formatUsd, formatUsdPrice, signedPct, signedUsd } from '@soba/glass-format'
import { marginPct, venueWords } from '../cards/positions'
import { predictionCardId, predictionWords, questionLines } from '../cards/predictions'
import { liqFrom } from '../cards/rows'
import type { TradeOrder } from '../trade/orders'
import { STOP_RANGE_PCT } from '../trade/orders'
import { concreteAction, concreteBet, showPrice, showQty, venuePrice, venueSize } from '../trade/terms'
import { HL_QUOTE, spotNameOf } from '../venues/hyperliquid/swap'
import type { Position, VenueOrder } from '../venues/types'
import type { ShortcutFire, ShortcutTarget } from './rules'

/**
 * What a fired shortcut proposes, exactly: the orders it would send (with
 * their exact sizes and trigger prices, checked again at the tap), the words
 * on the lens, Telegram and the website, and how long the offer stands. When
 * nothing can be proposed (no position left, trading off, a stop already at
 * entry), the plain reason, recorded in Activity as Skipped.
 */

export interface ProposeContext {
  canTrade(connectionId: string): boolean
  /** Open orders on a connection, for "cancel the rest". */
  ordersOf(connectionId: string): VenueOrder[]
  /** A Hyperliquid connection Sōba can trade on (spot ↔ perps, spot swaps), preferring this one. */
  hyperliquidFor(prefer?: string): string | null
  /** "Hyperliquid", or "Hyperliquid · …4f2a" when there are two accounts there. */
  appName(connectionId: string): string
}

export interface Proposal {
  orders: TradeOrder[]
  /** The operation and quantity, on the frame and its Review choice: "Close 25% · 105 NEAR". */
  label: string
  /** The read-back before it sends, as any review of that operation reads. */
  confirm: CardLine[]
  /** What Tap does on the read-back: "send", "set stop", "apply". */
  verb: string
  /** What it acts on, for the review's header: "NEAR", "bet". */
  target: string
  /** For the row in Activity: the coin, and the operation in a few words ("close 25%"). */
  coin: string
  op: string
  /** What the operation moves, in dollars at today's price ("~$316"), for the frame's Suggests line. */
  money?: string
  account: string
  ttlMs: number
  connectionId: string | null
}

export type Plan = { ok: true; proposal: Proposal } | { ok: false; reason: string }

/** What fired, as the frame says it: a title, the two lines and one sentence for Activity and toasts. */
export interface FireWords {
  title: string
  /** The target and its actual condition, then the saved rule: "ETH short · liq 4.6% away" / "Rule: …". */
  lines: string[]
  /** What happened, as a sentence for a proposal's first line: "NEAR short hit -58.6% on margin". */
  said: string
  summary: string
  icon: LensIcon
  connectionId: string | null
  /** A notice's header: "Risk" for a held position, "Price alert" otherwise. */
  frame: string
  /** The holding it's about, when it's open (the notice offers View position). */
  opens?: string
}

const sameCoin = (a: string, b: string) => a.toUpperCase() === b.toUpperCase()
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/** "ETH short · liq 4.6% away", "ETH $3,012 · +3.4% in 15 min", then "Rule: ETH liq under 5%". */
export function fireWords(fire: ShortcutFire): FireWords {
  const s = fire.shortcut
  const target = fire.target
  const why = reasonOf(s, target)
  return {
    title: s.name,
    lines: [why.line, `Rule: ${lowerFirst(describeWhen(s.when))}`],
    said: why.said ?? why.line,
    summary: `${s.name}: ${why.line}`,
    icon: shortcutIcon(s.when),
    connectionId: why.connectionId,
    frame: target.k === 'position' ? 'Risk' : 'Price alert',
    ...(why.opens ? { opens: why.opens } : {}),
  }
}

function reasonOf(
  s: Shortcut,
  target: ShortcutTarget,
): { line: string; said?: string; connectionId: string | null; opens?: string } {
  switch (target.k) {
    case 'position': {
      const p = target.position
      const name = `${p.symbol} ${p.side}`
      const at = { connectionId: p.connectionId, opens: `pos:${p.connectionId}:${p.instrument}:${p.side}` }
      switch (s.when.k) {
        case 'liq':
          return {
            ...at,
            line: `${name} ${GLYPH.dot} ${liqFrom(p.liquidationDistancePct ?? 0)} from liquidation`,
          }
        case 'roi':
          return {
            ...at,
            line: `${name} ${GLYPH.dot} ${marginPct(p.returnOnMargin * 100)} on margin`,
            said: `${name} hit ${marginPct(p.returnOnMargin * 100)} on margin`,
          }
        case 'pnl':
          return {
            ...at,
            line: `${name} ${GLYPH.dot} P/L ${signedUsd(p.unrealizedPnlUsd)}`,
            said: `${name} P/L hit ${signedUsd(p.unrealizedPnlUsd)}`,
          }
        case 'funding':
          return { ...at, line: `${name} ${GLYPH.dot} pays funding` }
        default:
          return { ...at, line: `${name} ${GLYPH.dot} ${marginPct(p.returnOnMargin * 100)} on margin` }
      }
    }
    case 'coin': {
      const move =
        target.change !== undefined && s.when.k === 'move'
          ? ` ${GLYPH.dot} ${signedPct(target.change)} in ${s.when.minutes} min`
          : ''
      return {
        line: `${target.coin} $${formatUsdPrice(target.price)}${move}`,
        connectionId: target.positions[0]?.connectionId ?? null,
      }
    }
    case 'bet': {
      const b = target.bet
      const move =
        target.change !== undefined
          ? ` ${GLYPH.dot} ${target.change > 0 ? '+' : ''}${Math.round(target.change * 100)}¢`
          : ''
      return {
        line: `${b.outcome} ${formatCents(b.price)}${move}`,
        connectionId: b.connectionId,
        opens: predictionCardId(b),
      }
    }
    case 'app':
      return { line: `${target.name} ${formatUsd(target.valueUsd)}`, connectionId: target.connectionId }
    case 'fill': {
      const f = target.fill
      return {
        line: `Filled: ${f.side === 'buy' ? 'bought' : 'sold'} ${formatQty(f.size)} ${f.market}`,
        connectionId: f.connectionId,
      }
    }
  }
}

/** The position an action works on: the one that fired, or the largest in that coin. */
function positionOf(target: ShortcutTarget): Position | null {
  if (target.k === 'position') return target.position
  if (target.k === 'coin' || target.k === 'fill') {
    const held = [...target.positions].sort((a, b) => b.size * b.markPrice - a.size * a.markPrice)
    return held[0] ?? null
  }
  return null
}

const coinOf = (target: ShortcutTarget): string | null =>
  target.k === 'position'
    ? target.position.symbol
    : target.k === 'coin'
      ? target.coin
      : target.k === 'fill'
        ? target.fill.market
        : null

const ttlOf = (s: Shortcut) => (MARKET_KINDS.includes(s.do.k) ? SHORTCUTS.marketTtlMs : SHORTCUTS.otherTtlMs)

/** The exact orders a fired shortcut proposes, or why it can't propose anything. */
export function planProposal(fire: ShortcutFire, ctx: ProposeContext): Plan {
  const s = fire.shortcut
  const action = s.do
  const target = fire.target
  const skip = (reason: string): Plan => ({ ok: false, reason })
  const done = (p: Omit<Proposal, 'ttlMs'>): Plan => ({ ok: true, proposal: { ...p, ttlMs: ttlOf(s) } })

  const needPosition = (): Position | string => {
    const p = positionOf(target)
    if (!p) return `No open ${coinOf(target) ?? ''} position`.replace('  ', ' ')
    if (!ctx.canTrade(p.connectionId)) return `Trading is off for ${ctx.appName(p.connectionId)}`
    return p
  }
  /** One position action, worded and sized exactly as its own review would be. */
  const onPosition = (p: Position, a: Parameters<typeof concreteAction>[1], label: string, op: string) => {
    const exact = concreteAction(p, a)
    const words = venueWords(p, exact, ctx.appName(p.connectionId))
    // The dollars it moves at today's price: a close's part, or the whole position a stop covers.
    const size =
      exact.kind === 'close'
        ? (exact.size ?? p.size)
        : exact.kind === 'stop' || exact.kind === 'target'
          ? (exact.size ?? p.size)
          : null
    return {
      order: { kind: 'venue' as const, connectionId: p.connectionId, action: exact },
      label,
      confirm: words.confirm,
      verb: words.verb ?? 'send',
      target: p.symbol,
      coin: p.symbol,
      op,
      ...(size !== null ? { money: `~${formatUsd(size * p.markPrice)}` } : {}),
      account: ctx.appName(p.connectionId),
      connectionId: p.connectionId,
    }
  }

  switch (action.k) {
    case 'notify':
    case 'bulk':
      return skip('Nothing to send')

    case 'close': {
      const p = needPosition()
      if (typeof p === 'string') return skip(p)
      const what = { kind: 'close' as const, instrument: p.instrument, side: p.side, percent: action.pct }
      const exact = concreteAction(p, what)
      const size = exact.kind === 'close' ? (exact.size ?? 0) : 0
      if (size <= 0) return skip(`${p.symbol} is too small to split`)
      const op = action.pct >= 100 ? 'close position' : `close ${action.pct}%`
      const { order, ...rest } = onPosition(
        p,
        what,
        `${op.charAt(0).toUpperCase()}${op.slice(1)} ${GLYPH.dot} ${showQty(p, size)} ${p.symbol}`,
        op,
      )
      return done({ ...rest, orders: [order] })
    }

    case 'stop':
    case 'target': {
      const p = needPosition()
      if (typeof p === 'string') return skip(p)
      const isStop = action.k === 'stop'
      const existing = isStop ? p.stopPrice : p.takeProfitPrice
      const clear: TradeOrder[] =
        existing === null
          ? []
          : [
              {
                kind: 'venue',
                connectionId: p.connectionId,
                // Names the one it replaces: a different stop by the tap is a different approval.
                action: {
                  kind: isStop ? 'clearStop' : 'clearTarget',
                  instrument: p.instrument,
                  side: p.side,
                  price: existing,
                },
              },
            ]
      const what = { kind: action.k, instrument: p.instrument, side: p.side, distancePct: action.pct }
      const exact = concreteAction(p, what)
      const price = exact.kind === 'stop' || exact.kind === 'target' ? (exact.price ?? 0) : 0
      const word = isStop ? 'stop' : 'target'
      const { order, ...rest } = onPosition(
        p,
        what,
        `Set ${word} ${showPrice(price)} ${GLYPH.dot} ${showQty(p, venueSize(p, p.size))} ${p.symbol}`,
        `set ${word}`,
      )
      return done({ ...rest, orders: [...clear, order] })
    }

    case 'stopToEntry': {
      const p = needPosition()
      if (typeof p === 'string') return skip(p)
      const inProfit = p.side === 'long' ? p.markPrice > p.entryPrice : p.markPrice < p.entryPrice
      if (!inProfit) return skip(`${p.symbol} isn't in profit, so entry is past the price`)
      const distance = (Math.abs(p.markPrice - p.entryPrice) / p.markPrice) * 100
      if (distance < STOP_RANGE_PCT.min) return skip(`${p.symbol} is too close to its entry for a stop`)
      if (p.stopPrice !== null && Math.abs(p.stopPrice - p.entryPrice) / p.entryPrice < 0.001)
        return skip(`${p.symbol}'s stop is already at entry`)
      const clear: TradeOrder[] =
        p.stopPrice === null
          ? []
          : [
              {
                kind: 'venue',
                connectionId: p.connectionId,
                action: { kind: 'clearStop', instrument: p.instrument, side: p.side, price: p.stopPrice },
              },
            ]
      const entry = venuePrice(p, p.entryPrice)
      const account = ctx.appName(p.connectionId)
      const size = venueSize(p, p.size)
      const held = `${showQty(p, size)} ${p.symbol}`
      const stopAtEntry = {
        kind: 'stop' as const,
        instrument: p.instrument,
        side: p.side,
        distancePct: Math.round(distance * 100) / 100,
        price: entry,
        size,
      }
      // Its review is any stop's (what, how far, its dollars, "If hit: about break-even"),
      // then the one thing a stop at entry doesn't promise.
      const words = venueWords(p, stopAtEntry, account)
      return done({
        orders: [...clear, { kind: 'venue', connectionId: p.connectionId, action: stopAtEntry }],
        money: `~${formatUsd(size * p.markPrice)}`,
        label: `Stop to entry ${showPrice(entry)} ${GLYPH.dot} ${held}`,
        // Four lines already (replacing a stop names the old one): the account stays, the note goes.
        confirm:
          words.confirm.length >= 4
            ? words.confirm
            : [...words.confirm, { text: 'Fees and slippage still apply', tone: 'dim' as const }],
        verb: 'set stop',
        target: p.symbol,
        coin: p.symbol,
        op: 'stop to entry',
        account,
        connectionId: p.connectionId,
      })
    }

    case 'margin': {
      const p = needPosition()
      if (typeof p === 'string') return skip(p)
      if (p.marginMode !== 'isolated') return skip(`${p.symbol} uses cross margin`)
      const what = { kind: 'margin' as const, instrument: p.instrument, side: p.side, deltaUsd: action.usd }
      const { order, ...rest } = onPosition(
        p,
        what,
        `Add ${formatUsd(action.usd)} margin ${GLYPH.dot} ${p.symbol} ${p.side}`,
        'add margin',
      )
      return done({ ...rest, orders: [order] })
    }

    case 'cancel': {
      const coin = coinOf(target)
      const connectionId =
        positionOf(target)?.connectionId ?? (target.k === 'fill' ? target.fill.connectionId : null)
      if (!coin || !connectionId) return skip('No coin to cancel orders on')
      if (!ctx.canTrade(connectionId)) return skip(`Trading is off for ${ctx.appName(connectionId)}`)
      const orders = ctx.ordersOf(connectionId).filter((o) => sameCoin(o.symbol, coin))
      if (orders.length === 0) return skip(`No open ${coin} orders`)
      const n = orders.length
      const account = ctx.appName(connectionId)
      return done({
        orders: orders.map((order) => ({ kind: 'cancel', connectionId, order })),
        label: `Cancel ${n} ${coin} order${n === 1 ? '' : 's'}`,
        confirm: [
          { text: `Cancel ${n} open ${coin} order${n === 1 ? '' : 's'}`, tone: 'bright' },
          { text: 'Includes stops and targets', tone: 'normal' },
          { text: account, tone: 'normal' },
          { text: `Position${n === 1 ? '' : 's'} stay open`, tone: 'dim' },
        ],
        verb: n === 1 ? 'cancel order' : 'cancel orders',
        target: coin,
        coin,
        op: 'cancel orders',
        account,
        connectionId,
      })
    }

    case 'move': {
      const connectionId = ctx.hyperliquidFor(
        positionOf(target)?.connectionId ?? (target.k === 'app' ? target.connectionId : undefined),
      )
      if (!connectionId) return skip('No Hyperliquid app to move money on')
      const from = action.to === 'perps' ? 'spot' : 'perps'
      const account = ctx.appName(connectionId)
      return done({
        orders: [{ kind: 'transfer', connectionId, order: { to: action.to, amountUsd: action.usd } }],
        label: `Move ${formatUsd(action.usd)} to ${action.to}`,
        confirm: [
          { text: `Move ${formatUsd(action.usd)} ${HL_QUOTE} to ${action.to}`, tone: 'bright' },
          { text: `From ${from}, same account`, tone: 'normal' },
          { text: account, tone: 'normal' },
        ],
        verb: 'send',
        target: HL_QUOTE,
        coin: HL_QUOTE,
        op: `move to ${action.to}`,
        account,
        connectionId,
      })
    }

    case 'swap': {
      if (target.k !== 'coin') return skip('A swap needs a coin price')
      const connectionId = ctx.hyperliquidFor()
      if (!connectionId) return skip('No Hyperliquid app to swap on')
      const spot = spotNameOf(target.coin)
      const buying = action.side === 'buy'
      const order = buying
        ? { sell: HL_QUOTE, buy: spot, amountUsd: action.usd }
        : { sell: spot, buy: HL_QUOTE, amountUsd: action.usd }
      const account = ctx.appName(connectionId)
      const about = formatQty(action.usd / target.price)
      return done({
        orders: [{ kind: 'swap', connectionId, order, quote: HL_QUOTE }],
        label: `${buying ? 'Buy' : 'Sell'} ${formatUsd(action.usd)} ${target.coin}`,
        confirm: [
          {
            text: buying
              ? `Swap ${formatUsd(action.usd)} ${HL_QUOTE} to ${target.coin}`
              : `Swap ${formatUsd(action.usd)} of ${target.coin} to ${HL_QUOTE}`,
            tone: 'bright',
          },
          { text: `About ${about} ${target.coin} at ~$${formatUsdPrice(target.price)}`, tone: 'normal' },
          { text: account, tone: 'normal' },
        ],
        verb: 'send',
        target: target.coin,
        coin: target.coin,
        op: `${buying ? 'buy' : 'sell'} ${formatUsd(action.usd)}`,
        account,
        connectionId,
      })
    }

    case 'sellBet':
    case 'buyBet': {
      if (target.k !== 'bet') return skip('No bet to trade')
      const b = target.bet
      if (!b.canTrade || !ctx.canTrade(b.connectionId))
        return skip(`Trading is off for ${ctx.appName(b.connectionId)}`)
      // A question the lens can't read back whole is reviewed on the website, never here.
      if (questionLines(b.title).length > 2) return skip('The question is too long for the lens')
      // The exact shares it sells, as the review shows them.
      const bet = concreteBet(
        b,
        action.k === 'sellBet'
          ? { kind: 'sell', tokenId: b.tokenId, percent: action.pct }
          : { kind: 'buy', tokenId: b.tokenId, usd: action.usd },
      )
      if (bet.kind === 'sell' && (bet.shares ?? 0) <= 0) return skip('The holding is too small to sell')
      const words = predictionWords(b, bet)
      return done({
        orders: [{ kind: 'prediction', connectionId: b.connectionId, action: bet }],
        ...(bet.kind === 'sell' ? { money: `~${formatUsd((bet.shares ?? 0) * b.price)}` } : {}),
        label: words.summary ?? words.label,
        confirm: words.confirm,
        verb: 'send',
        target: 'bet',
        coin: b.outcome,
        op: action.k === 'sellBet' ? `sell ${action.pct}%` : `buy ${formatUsd(action.usd)}`,
        account: ctx.appName(b.connectionId),
        connectionId: b.connectionId,
      })
    }
  }
}
