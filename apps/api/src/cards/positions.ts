import {
  type Card,
  type CardAction,
  type CardLine,
  DEFAULT_GLASSES_SETTINGS,
  FRESHNESS,
  GLYPH,
  type Mode,
  PRESET_CHOICES,
  type Presets,
  protectedBeforeLiquidation,
  RISK,
  VENUES,
} from '@soba/core'
import { compactUsd, glanceQty, lensSafe } from '@soba/glass-format'
import {
  closeSize,
  positionTerms,
  sealTerms,
  showPrice,
  showQty,
  triggerPrice,
  venueSize,
} from '../trade/terms'
import type { AccountSnapshot, Position, VenueAction } from '../venues/types'
import { formatUsd, formatUsdPrice, signedUsd } from './numbers'
import { liqFrom, positionRow } from './rows'

/** Characters on a lens body line, counted as the lens spells them. */
const LINE = 40
const lensLength = (text: string) => lensSafe(text).length

/** The open P/L a close of `size` takes, at today's price, before fees. */
function closePnl(p: Position, size: number): number {
  return p.size > 0 ? p.unrealizedPnlUsd * (size / p.size) : 0
}

/** What a stop or target at `price` makes or loses on `size`, against the entry, before fees. */
export function hitPnl(p: Position, price: number, size: number): number {
  return (price - p.entryPrice) * size * (p.side === 'long' ? 1 : -1)
}

/** "+$41", "-$17": an estimate of money made or lost ("Est." beside it already says so; no "~"). */
export const estPnl = (value: number) => signedUsd(value)

/** "est. P/L ~-$17", or "about break-even" for a stop at entry. */
export function pnlWords(value: number): string {
  return Math.abs(value) < 0.01 ? 'about break-even' : `est. P/L ${estPnl(value)}`
}

/** "2", "2.5", "12": a distance from the price now, as a share (0.02 → "2%"). */
function awayPct(share: number): string {
  const pct = share * 100
  return `${Number(pct.toFixed(pct >= 10 ? 0 : 1))}%`
}

/**
 * Turns live account data into glasses cards, in the final lens spec's words:
 * a holding's risk first ("Liq 14% away · no stop"), and every read-back
 * naming the operation, the quantity and the account.
 */

export function positionCardId(p: Position): string {
  return `pos:${p.connectionId}:${p.instrument}:${p.side}`
}

/** Action ids are opaque to the plugin; the server re-validates them against live state. */
export function encodeAction(connectionId: string, action: VenueAction): string {
  const head = `${connectionId}|${action.kind}|${action.instrument}|${action.side}`
  switch (action.kind) {
    case 'close':
      return `${head}|${action.percent}`
    case 'margin':
      return `${head}|${action.deltaUsd}`
    case 'stop':
    case 'target':
      return `${head}|${action.distancePct}`
    case 'clearStop':
    case 'clearTarget':
      return `${head}|0`
    case 'leverage':
      return `${head}|${action.leverage}`
  }
}

/** Only the user's preset values decode; anything else (a tampered or stale id) is refused. */
export function decodeAction(
  id: string,
  presets: Presets = DEFAULT_GLASSES_SETTINGS.presets,
): { connectionId: string; action: VenueAction } | null {
  const parts = id.split('|')
  if (parts.length !== 5) return null
  const [connectionId, kind, instrument, side, raw] = parts as [string, string, string, string, string]
  const value = Number(raw)
  if (!connectionId || !instrument || !Number.isFinite(value)) return null
  if (side !== 'long' && side !== 'short') return null
  const target = { instrument, side } as const
  switch (kind) {
    case 'close':
      return presets.closePercents.includes(value)
        ? { connectionId, action: { ...target, kind: 'close', percent: value } }
        : null
    case 'margin':
      return Math.abs(value) === presets.marginStepUsd
        ? { connectionId, action: { ...target, kind: 'margin', deltaUsd: value } }
        : null
    // Stops, targets and leverage swipe between the allowed choices on the read-back.
    case 'stop':
      return value === presets.stopDistancePct || isChoice(PRESET_CHOICES.stopDistancePct, value)
        ? { connectionId, action: { ...target, kind: 'stop', distancePct: value } }
        : null
    case 'target':
      return value === presets.targetDistancePct || isChoice(PRESET_CHOICES.targetDistancePct, value)
        ? { connectionId, action: { ...target, kind: 'target', distancePct: value } }
        : null
    case 'leverage':
      return isChoice(PRESET_CHOICES.leverageSteps, value)
        ? { connectionId, action: { ...target, kind: 'leverage', leverage: value } }
        : null
    case 'clearStop':
      return { connectionId, action: { ...target, kind: 'clearStop' } }
    case 'clearTarget':
      return { connectionId, action: { ...target, kind: 'clearTarget' } }
    default:
      return null
  }
}

const isChoice = (choices: readonly number[], value: number) => choices.includes(value)

function targetOf(p: Position): { instrument: string; side: Position['side'] } {
  return { instrument: p.instrument, side: p.side }
}

/** Venues whose take-profits Sōba reads back (so it never sets a second one blind). */
const TARGET_VENUES: ReadonlySet<Position['venue']> = new Set(['hyperliquid', 'binance', 'bybit', 'okx'])

/**
 * Up to `count` preset values around the user's own, low to high, and where
 * the user's own sits among them (the read-back opens on it; swipes go lower
 * or higher from there).
 */
export function presetSpread(
  choices: readonly number[],
  first: number,
  count = 4,
): { values: number[]; index: number } {
  const near = choices
    .filter((c) => c !== first)
    .sort((a, b) => Math.abs(a - first) - Math.abs(b - first))
    .slice(0, count - 1)
  const values = [first, ...near].sort((a, b) => a - b)
  return { values, index: values.indexOf(first) }
}

/** @deprecated order: the user's value, then the bigger ones, then the smaller (kept for older callers). */
export function nearChoices(choices: readonly number[], first: number, count = 4): number[] {
  const { values, index } = presetSpread(choices, first, count)
  return [values[index]!, ...values.slice(index + 1), ...values.slice(0, index)]
}

/**
 * One action with its other preset values as swipe variants, low to high:
 * the user's own value is the action itself; `lower` says how many variants
 * come before it.
 */
export function withVariants(
  spread: { values: number[]; index: number },
  make: (value: number) => CardAction,
  unit?: string,
): CardAction {
  const actions = spread.values.map(make)
  const main = actions[spread.index]!
  const variants = actions
    .filter((_, i) => i !== spread.index)
    .map(({ variants: _, unit: __, lower: ___, ...v }) => v)
  if (variants.length === 0) return main
  return { ...main, variants, lower: spread.index, ...(unit ? { unit } : {}) }
}

/** "$3.04", "$58,920": a trigger or price as the read-back prints it. */
const usd = (value: number) => `$${formatUsdPrice(value)}`

function glancePrice(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 100_000) return `${(n / 1_000).toFixed(0)}K`
  if (abs >= 10_000) return `${(n / 1_000).toFixed(1)}K`
  if (abs >= 1_000) return Math.round(n).toLocaleString('en-US')
  if (abs >= 1) return n.toFixed(2)
  return String(Number(n.toPrecision(3)))
}

/** "-2.5%", "-58.6%", "+676%": a return on margin, one decimal until it's big. */
export function marginPct(value: number): string {
  const abs = Math.abs(value)
  return `${value >= 0 ? '+' : '-'}${abs.toFixed(abs >= 100 ? 0 : 1)}%`
}

/** The venue, and which account when the user has more than one there. */
function venueAccount(p: { venue: Position['venue'] }, account?: string): string {
  return account ?? VENUES[p.venue].name
}

/**
 * What an action on a position is called, its read-back (final spec, "Read-back,
 * per operation") and its exact terms: the same words whether it came from a
 * preset on the card, a spoken command or a shortcut.
 */
export function venueWords(
  p: Position,
  action: VenueAction,
  account?: string,
): Pick<CardAction, 'label' | 'confirm' | 'tag' | 'verb' | 'summary' | 'terms' | 'review'> {
  const name = `${p.symbol} ${p.side}`
  const where = venueAccount(p, account)
  // Quantities exactly as sent: the venue's precision, never compacted.
  const heldSize = venueSize(p, p.size)
  const held = `${showQty(p, heldSize)} ${p.symbol}`
  const terms = positionTerms(p, action)
  // Each review answers the wearer's questions in order (round 3): what, how much in
  // dollars, what it does to their money, where.
  switch (action.kind) {
    case 'close': {
      const all = action.percent >= 100
      const size = closeSize(p, action.percent)
      const qty = `${showQty(p, size)} ${p.symbol}`
      const label = all ? 'Close position' : `Close ${action.percent}%`
      const value = `~${formatUsd(size * p.markPrice)}`
      return {
        label,
        tag: `${action.percent}%`,
        summary: `${label} ${GLYPH.dot} ${qty} ${GLYPH.dot} ${value}`,
        verb: 'send',
        terms,
        confirm: [
          { text: all ? `Close all of ${name}` : `Close ${action.percent}% of ${name}`, tone: 'bright' },
          { text: `${qty} ${GLYPH.dot} ${value} at market`, tone: 'normal' },
          { text: `Est. P/L ${estPnl(closePnl(p, size))} before fees`, tone: 'normal' },
          { text: where, tone: 'normal' },
        ],
        // Lens 3.0: the position before and after, from the same sizes, and the price it fills near.
        review: {
          rows: [
            {
              label: 'Size',
              before: glanceQty(heldSize).slice(0, 12),
              after: all ? 'closed' : `${glanceQty(heldSize - size)} ${p.symbol}`.slice(0, 16),
            },
          ],
          // "At market" is in the line above: the price and that it moves are what's left to say.
          price: `Near ${usd(p.markPrice)} ${GLYPH.dot} may move`,
        },
      }
    }
    case 'stop':
    case 'target': {
      const isStop = action.kind === 'stop'
      const price = action.price ?? triggerPrice(p, action.kind, action.distancePct)
      const had = isStop ? p.stopPrice : p.takeProfitPrice
      const word = isStop ? 'stop' : 'target'
      const size = action.size ?? heldSize
      const value = `~${formatUsd(size * p.markPrice)}`
      const away = Math.abs(price - p.markPrice) / p.markPrice
      const first = `${had === null ? 'Set' : 'Move'} ${name} ${word} ${had === null ? 'at' : 'to'} ${showPrice(price)}`
      const withAway = `${first} (${awayPct(away)} away)`
      const hit = `If hit: ${pnlWords(hitPnl(p, price, size))}`
      const sizeLine =
        had === null
          ? `All ${showQty(p, size)} ${p.symbol} ${GLYPH.dot} ${value}`
          : `From ${showPrice(had)} ${GLYPH.dot} ${showQty(p, size)} ${p.symbol} ${GLYPH.dot} ${value}`
      // The account rides on the size line when it fits, leaving line 4 for the swipe unit.
      const withWhere = `${sizeLine} ${GLYPH.dot} ${where}`
      const confirm: CardLine[] = [
        { text: lensLength(withAway) <= LINE ? withAway : first, tone: 'bright' },
        ...(had === null && lensLength(withWhere) <= LINE
          ? [
              { text: withWhere, tone: 'normal' as const },
              { text: hit, tone: 'normal' as const },
            ]
          : [
              // The account on its own line, third, as the spec orders it; the money last.
              { text: sizeLine, tone: 'normal' as const },
              { text: where, tone: 'normal' as const },
              { text: hit, tone: 'normal' as const },
            ]),
      ]
      // Lens 3.0's ladder: where the new trigger lands between liquidation, entry and the mark.
      const rung = (label: string, px: number, key?: boolean) => ({
        label: `${label} ${glancePrice(px)}`.slice(0, 12),
        price: px,
        ...(key ? { key } : {}),
      })
      return {
        label: `${had === null ? 'Set' : 'Move'} ${word} ${action.distancePct}% away`,
        tag: `${action.distancePct}%`,
        summary: `${isStop ? 'Stop' : 'Target'} at ${showPrice(price)} ${GLYPH.dot} ${held}`,
        verb: `${had === null ? 'set' : 'move'} ${word}`,
        terms,
        confirm,
        review: {
          rows: [
            {
              label: isStop ? 'Stop' : 'Target',
              before: had === null ? 'none' : glancePrice(had),
              after: glancePrice(price),
            },
          ],
          price: `Mark ${usd(p.markPrice)}`,
          levels: [
            ...(p.liquidationPrice !== null ? [rung('LIQ', p.liquidationPrice, true)] : []),
            rung(isStop ? 'STOP' : 'TARGET', price, true),
            rung('ENTRY', p.entryPrice),
          ],
          mark: p.markPrice,
        },
      }
    }
    case 'clearStop':
    case 'clearTarget': {
      const isStop = action.kind === 'clearStop'
      const word = isStop ? 'stop' : 'target'
      const had = isStop ? p.stopPrice : p.takeProfitPrice
      return {
        label: `Remove ${word}`,
        summary: `Remove ${word} ${GLYPH.dot} ${name}`,
        verb: 'remove',
        terms,
        confirm: [
          {
            text: had === null ? `Remove ${name} ${word}` : `Remove ${name} ${word} at ${showPrice(had)}`,
            tone: 'bright',
          },
          {
            text: `${held} ${GLYPH.dot} ~${formatUsd(heldSize * p.markPrice)} ${GLYPH.dot} no ${word} after`,
            tone: 'normal',
          },
          { text: where, tone: 'normal' },
        ],
      }
    }
    case 'margin': {
      const delta = action.deltaUsd
      const amount = `$${Math.abs(delta)}`
      return {
        label: delta > 0 ? `Add ${amount} margin` : `Remove ${amount} margin`,
        // Its chip when add and remove share one row (a swipe between them).
        tag: `${delta > 0 ? '+' : '−'}${amount}`,
        summary: `${delta > 0 ? 'Add' : 'Remove'} ${amount} margin ${GLYPH.dot} ${name}`,
        verb: 'apply',
        terms,
        confirm: [
          {
            text: delta > 0 ? `Add ${amount} margin to ${name}` : `Remove ${amount} margin from ${name}`,
            tone: 'bright',
          },
          { text: 'Isolated position only', tone: 'normal' },
          { text: where, tone: 'normal' },
          { text: delta > 0 ? `Uses ${amount} of free margin` : 'Liquidation may move closer', tone: 'dim' },
        ],
      }
    }
    case 'leverage': {
      const now = Math.round(p.leverage)
      return {
        label: `Leverage ${now}x to ${action.leverage}x`,
        tag: `${action.leverage}x`,
        summary: `${name}: ${now}x to ${action.leverage}x`,
        verb: 'apply',
        terms,
        confirm: [
          { text: `${name}: ${now}x to ${action.leverage}x`, tone: 'bright' },
          {
            text:
              action.leverage > p.leverage
                ? 'Less margin held; liq moves closer'
                : 'More margin held; liq moves away',
            tone: 'normal',
          },
          { text: where, tone: 'normal' },
        ],
      }
    }
  }
}

/**
 * A holding's quick actions, in the final spec's order: Close 25% · Close 50%
 * · Close position · Set stop, or Move and Remove it · the same for the target
 * · Leverage (swipe the step) · Add and Remove margin (isolated only).
 */
function positionActions(p: Position, presets: Presets, account?: string): CardAction[] {
  const make = (action: VenueAction): CardAction => {
    const id = encodeAction(p.connectionId, action)
    // The plan the read-back shows, sealed by the server for this action.
    return { id, ...venueWords(p, action, account), terms: sealTerms(id, positionTerms(p, action)) }
  }
  // A part too small for the venue's lot size isn't offered (it would send nothing).
  const percents = [...presets.closePercents]
    .sort((a, b) => a - b)
    .filter((percent) => closeSize(p, percent) > 0)
  const close = (percent: number) => make({ ...targetOf(p), kind: 'close', percent })
  const actions: CardAction[] = []
  // Set a stop, or once there is one, move it (swipe the distance) or remove it.
  actions.push(
    withVariants(
      presetSpread(PRESET_CHOICES.stopDistancePct, presets.stopDistancePct),
      (distancePct) => make({ ...targetOf(p), kind: 'stop', distancePct }),
      'stop distance',
    ),
    ...(p.stopPrice === null ? [] : [make({ ...targetOf(p), kind: 'clearStop' })]),
  )
  if (TARGET_VENUES.has(p.venue))
    actions.push(
      withVariants(
        presetSpread(PRESET_CHOICES.targetDistancePct, presets.targetDistancePct),
        (distancePct) => make({ ...targetOf(p), kind: 'target', distancePct }),
        'target distance',
      ),
      ...(p.takeProfitPrice === null ? [] : [make({ ...targetOf(p), kind: 'clearTarget' })]),
    )
  // Leverage: the steps nearest what it runs at now, a swipe apart; the step below first (less risk).
  const lev = leverageSpread(p.leverage)
  if (lev)
    actions.push(
      withVariants(lev, (leverage) => make({ ...targetOf(p), kind: 'leverage', leverage }), 'leverage'),
    )
  // Margin moves only on isolated positions: add, and take some back.
  const step = presets.marginStepUsd
  const margin = (deltaUsd: number) => make({ ...targetOf(p), kind: 'margin', deltaUsd })
  const margins = p.marginMode === 'isolated' ? [margin(step), margin(-step)] : []
  // A card holds 8. When everything is offered (isolated, with a stop and a target), rows share:
  // first the part closes (a swipe picks the part), then add and remove margin (a swipe between).
  const parts = percents.filter((percent) => percent < 100)
  let closes = percents.map(close)
  if (closes.length + actions.length + margins.length > CARD_ACTIONS && parts.length > 1)
    closes = [
      withVariants({ values: parts.slice(0, 4), index: 0 }, close, 'part to close'),
      ...percents.filter((percent) => percent >= 100).map(close),
    ]
  const marginRows =
    margins.length && closes.length + actions.length + margins.length > CARD_ACTIONS
      ? [withVariants({ values: [-step, step], index: 1 }, margin, 'margin')]
      : margins
  return [...closes, ...actions, ...marginRows].slice(0, CARD_ACTIONS)
}

/**
 * The leverage steps around the one a position runs at now (at most four, so
 * three swipe variants), the nearest step below it first. Null when there is
 * nowhere to go.
 */
function leverageSpread(now: number): { values: number[]; index: number } | null {
  const current = Math.round(now)
  const steps = PRESET_CHOICES.leverageSteps.filter((s) => s !== current)
  const nearest = [...steps].sort((a, b) => Math.abs(a - current) - Math.abs(b - current)).slice(0, 4)
  const values = nearest.sort((a, b) => a - b)
  if (!values.length) return null
  const below = values.filter((v) => v < current)
  return { values, index: below.length ? below.length - 1 : 0 }
}

/** Actions a card carries at most (the card schema's limit). */
const CARD_ACTIONS = 8

/**
 * A holding's Detail (final spec, "Detail"): its risk in words on the first
 * two lines, so the chart below never hides it; size, venue, entry and price
 * on the text fallback.
 */
export function positionCard(
  p: Position,
  presets: Presets = DEFAULT_GLASSES_SETTINGS.presets,
  /** "Hyperliquid", or "Hyperliquid · …4f2a" when the user has two accounts there. */
  account?: string,
  /** A short tag for the header when the user has two accounts on this venue ("H1"). */
  tag?: string,
): Card {
  const where = venueAccount(p, account)
  const liq = p.liquidationDistancePct
  // "Stop $59,307 (2% away) · 13% from liquidation", as much as the lens's 40 characters hold.
  const stopAway = p.stopPrice === null ? null : (Math.abs(p.markPrice - p.stopPrice) / p.markPrice) * 100
  const stop = p.stopPrice === null ? 'No stop' : `Stop ${usd(p.stopPrice)}`
  const liqWords = liq === null ? 'liquidation unknown' : `${liqFrom(liq)} from liquidation`
  const riskLine =
    [
      stopAway === null ? null : `${stop} (${liqFrom(stopAway)} away) ${GLYPH.dot} ${liqWords}`,
      `${stop} ${GLYPH.dot} ${liqWords}`,
      liq === null ? null : `${stop} ${GLYPH.dot} liq ${liqFrom(liq)} away`,
    ].find((t): t is string => t !== null && t.length <= 40) ?? `${stop} ${GLYPH.dot} ${liqWords}`
  const urgent = liq !== null && liq < RISK.urgentLiqDistancePct && !protectedBeforeLiquidation(p)
  return {
    id: positionCardId(p),
    kind: 'position',
    // "BTC long 6x · Hyperliquid": the app is named even when the chart takes the body.
    title: [`${p.symbol} ${p.side} ${Math.round(p.leverage)}x`, VENUES[p.venue].name, tag]
      .filter(Boolean)
      .join(` ${GLYPH.dot} `),
    // Actions' header names the account too when there are two on this venue.
    subject: [`${p.symbol} ${p.side}`, tag].filter(Boolean).join(` ${GLYPH.dot} `),
    target: p.symbol,
    account: where,
    mode: p.mode,
    asOf: p.asOf,
    body: [
      {
        text: `P/L ${signedUsd(p.unrealizedPnlUsd)} ${GLYPH.dot} ${marginPct(p.returnOnMargin * 100)} on margin`,
        tone: 'bright',
      },
      {
        text: riskLine,
        tone: urgent ? 'bright' : 'normal',
      },
      { text: `Size ${showQty(p, p.size)} ${p.symbol} ${GLYPH.dot} ${where}`, tone: 'normal' },
      { text: `Entry ${usd(p.entryPrice)} ${GLYPH.dot} price ${usd(p.markPrice)}`, tone: 'dim' },
    ],
    actions: positionActions(p, presets, account),
    row: positionRow(p),
    // Lens 3.0: the app's mark, and Detail's four numbers under the chart (or beside the ring).
    venue: p.venue,
    facts: [
      ['Mark', usd(p.markPrice)],
      ['P/L', signedUsd(p.unrealizedPnlUsd).slice(0, 20)],
      ['Size', `${glanceQty(p.size)} ${p.symbol}`.slice(0, 20)],
      ['To liq', liq === null ? 'unknown' : liqFrom(liq)],
    ],
  }
}

/** Positions most at risk first (closest liquidation), then by size of the move. */
export function byUrgency(a: Position, b: Position): number {
  const covered = Number(protectedBeforeLiquidation(a)) - Number(protectedBeforeLiquidation(b))
  if (covered) return covered
  const da = a.liquidationDistancePct ?? Number.POSITIVE_INFINITY
  const db = b.liquidationDistancePct ?? Number.POSITIVE_INFINITY
  if (da !== db) return da - db
  return Math.abs(b.unrealizedPnlUsd) - Math.abs(a.unrealizedPnlUsd)
}

/**
 * The session: Home's header ("TEST · P/L -$38") and the first card of More's
 * Accounts (every account together).
 */
export function liveSessionCard(input: {
  firstName: string
  snapshots: AccountSnapshot[]
  connectedApps: number
  /** The mode the user is viewing (badge on the card). */
  mode?: Mode
}): Card {
  const positions = input.snapshots.flatMap((s) => s.positions).sort(byUrgency)
  const predictions = input.snapshots.flatMap((s) => s.predictions ?? [])
  const total =
    positions.reduce((sum, p) => sum + p.unrealizedPnlUsd, 0) +
    predictions.reduce((sum, p) => sum + p.pnlUsd, 0)
  const open = positions.length + predictions.length
  const modes = new Set(input.snapshots.map((s) => s.mode))
  // The session is as fresh as its streamed data; polled wallets only count when they are all there is.
  const streamed = input.snapshots.filter((s) => VENUES[s.venue].kind !== 'wallet')
  const timed = streamed.length ? streamed : input.snapshots
  const asOf = timed.length ? Math.min(...timed.map((s) => s.asOf)) : undefined
  const near = positions.filter(
    (p) =>
      p.liquidationDistancePct !== null &&
      p.liquidationDistancePct < RISK.warnLiqDistancePct &&
      !protectedBeforeLiquidation(p),
  ).length

  const body: Card['body'] = []
  if (open === 0) body.push({ text: 'No open positions', tone: 'bright' })
  else
    body.push({
      text: `${open} position${open === 1 ? '' : 's'} ${GLYPH.dot} P/L ${signedUsd(total)}`,
      tone: 'bright',
    })
  if (open > 0)
    body.push({
      text: near ? `${near} near liquidation` : 'Nothing near liquidation',
      tone: near ? 'bright' : 'normal',
    })
  const apps = `${input.connectedApps} app${input.connectedApps === 1 ? '' : 's'}`
  const values = input.snapshots.map((s) => s.accountValueUsd).filter((v): v is number => v !== null)
  // Free to trade: what the trading apps report (wallets hold coins, not margin).
  const frees = input.snapshots
    .filter((s) => VENUES[s.venue].kind !== 'wallet')
    .map((s) => s.freeUsd)
    .filter((v): v is number => typeof v === 'number')
  const worth = values.reduce((sum, v) => sum + v, 0)
  body.push({
    text: values.length
      ? frees.length
        ? `${formatUsd(worth)} ${GLYPH.dot} ${formatUsd(frees.reduce((sum, v) => sum + v, 0))} free to trade`
        : `${formatUsd(worth)} across ${apps}`
      : `${apps} connected`,
    tone: 'dim',
  })

  return {
    id: 'session',
    kind: 'session',
    title: 'All accounts',
    mode: input.mode ?? (modes.size === 1 ? [...modes][0] : undefined),
    asOf,
    staleAfterMs: streamed.length ? undefined : FRESHNESS.polledStaleAfterMs,
    body,
    actions: [],
    // Home's header: what everything is worth ("$4.73M"); unknown until an account has answered.
    stat: values.length ? compactUsd(worth) : undefined,
  }
}
