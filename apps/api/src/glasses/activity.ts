import { GLYPH, LENS, type LensActivity, type Mode, type VenueId } from '@soba/core'
import {
  exactQty,
  fitFirst,
  formatCents,
  formatMarketPrice,
  formatUsd,
  formatUsdPrice,
  lensSafe,
  signedUsd,
} from '@soba/glass-format'
import { listActivity } from '../connections/repo'
import type { Fill } from '../venues/types'

/**
 * The lens's Activity (final spec, "Activity list and record"): every event
 * in this network, newest first, worded for four 40-character lines. A run
 * of fills becomes one batch ("12 ETH fills") so a bot can't push your own
 * last action out of sight; every fill stays inside it (View fills). A
 * proposal and how it ended are one event. Nothing here is ever deleted by
 * skipping or seeing it.
 */

/** Connecting or removing an app is housekeeping, not news for the lens. */
const QUIET = new Set(['connect', 'disconnect', 'trading'])

/** Rows read per page: fills batch, so a page of events needs more rows than it shows. */
const ROWS_PER_PAGE = 160
/** Other events read per page (trades, proposals, notices): never crowded out by fills. */
const EVENTS_PER_PAGE = 60
/** Fills further apart than this are separate batches, even with nothing else between them. */
const FILL_RUN_GAP_MS = 10 * 60_000

export type Row = Awaited<ReturnType<typeof listActivity>>[number]

export interface ActivityLookups {
  /** "Hyperliquid", or "Hyperliquid · …4f2a" when there are two accounts there. */
  account: (connectionId: string | null, venue: VenueId | null) => string
  /** The open holding a coin's event is about, if there is one (its card id). */
  holding: (connectionId: string | null, instrument: string, side?: string) => string | undefined
  /** A resting order's card id, so its record can open its Cancel while it still waits. */
  order?: (connectionId: string | null, orderId: string) => string | undefined
}

const D = ` ${GLYPH.dot} `
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const low = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/**
 * Text within `max` characters as the lens spells them ("…" is "..." there),
 * cut between words with a visible "..." when it runs long.
 */
export function fitLine(text: string, max = 40): string {
  const lens = lensSafe(text)
  if (lens.length <= max) return text
  let out = ''
  for (const word of lens.split(/\s+/).filter(Boolean)) {
    if (`${out} ${word}`.trim().length > max - 3) break
    out = `${out} ${word}`.trim()
  }
  return `${out || lens.slice(0, max - 3)}...`
}

/** Words in lines of at most 40 characters; past `lines`, the last line ends with "…". */
function wrap(text: string, lines = 2): string[] {
  const out: string[] = []
  let line = ''
  // Whole " · " parts first, so no line starts with the dot; a part too long breaks between words.
  for (const part of text.split(D).filter(Boolean)) {
    const joined = line ? `${line}${D}${part}` : part
    if (lensSafe(joined).length <= 40) {
      line = joined
      continue
    }
    if (line) out.push(line)
    line = ''
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (lensSafe(next).length > 40 && line) {
        out.push(line)
        line = word
      } else line = next
    }
  }
  if (line) out.push(line)
  if (out.length > lines) return [...out.slice(0, lines - 1), fitLine(out.slice(lines - 1).join(' '))]
  return out
}

/** "$316", "$9.12": a fill's dollars, when the venue gave them. */
const dollars = (fill: Fill) => (fill.valueUsd !== null ? `${D}${formatUsd(fill.valueUsd)}` : '')

/** "Bought 0.0018 ETH · $3.04", "Sold 120 Yes · $98": one fill as a row (round 3: dollars beside it). */
function fillRow(fill: Fill): string {
  const verb = fill.side === 'buy' ? 'Bought' : 'Sold'
  return `${verb} ${exactQty(fill.size)} ${fill.outcome ?? fill.market}${dollars(fill)}`
}

function fillLine(fill: Fill): string {
  const verb = fill.side === 'buy' ? 'Bought' : 'Sold'
  return fill.outcome
    ? `${verb} ${exactQty(fill.size)} ${fill.outcome} at ${formatCents(fill.price)}`
    : `${verb} ${exactQty(fill.size)} ${fill.market} at $${formatMarketPrice(fill.price)}`
}

/** What an outside fill did to the position, as its record's first line. */
function fillEffectLine(fill: Fill): string {
  const coin = fill.outcome ? 'bet' : fill.market
  const side = fill.positionSide ?? ''
  switch (fill.effect) {
    case 'opened':
      return `${coin} ${side} opened outside Soba`
    case 'added':
      return `Added to ${coin} ${side} outside Soba`
    case 'reduced':
      return `${coin} ${side} reduced outside Soba`
    case 'closed':
      return `${coin} ${side} closed outside Soba`
    case 'flipped':
      return `${coin} flipped ${side} to ${side === 'long' ? 'short' : 'long'} outside Soba`
    default:
      return `1 ${coin} order filled outside Soba`
  }
}

/** A list row's room: the pointer and age take the rest of the 40 ("▶ 12m "). */
const ROW_CHARS = 34

/** A fill a stop or target caused, or a liquidation (logged with `trigger`). */
const TRIGGERS = ['stop', 'target', 'liquidation'] as const
type Trigger = (typeof TRIGGERS)[number]
const triggerOf = (detail: Record<string, unknown>): Trigger | null =>
  TRIGGERS.find((t) => t === detail.trigger) ?? null
const isTrigger = (row: Row) => triggerOf(row.detail as Record<string, unknown>) !== null

/** "…4f2a" from "Hyperliquid · …4f2a": the part that tells two accounts apart. */
const tagOf = (where: string) => {
  const last = where.split(D).pop() ?? where
  return last.startsWith('…') ? last : where
}

/** "P/L +$41 after fees · Hyperliquid", keeping the account's distinguishing tag when it's long. */
const withAccount = (text: string, where: string) =>
  where ? fitFirst([`${text}${D}${where}`, `${text}${D}${tagOf(where)}`, text]) : text

/** Up to three record lines; the account joins only when none of them names it and there's room. */
function withWhere(lines: string[], where: string): string[] {
  const kept = lines.filter(Boolean).slice(0, 3)
  const named = kept.some((line) => line.includes(where) || line.includes(tagOf(where)))
  return named || kept.length >= 3 ? kept : [...kept, where]
}

/** A fill's P/L after fees, when the venue reported it (a reduce or close). */
const fillPnl = (fill: Fill) =>
  fill.closedPnlUsd !== undefined && fill.effect && fill.effect !== 'opened' && fill.effect !== 'added'
    ? fill.closedPnlUsd - (fill.feeUsd ?? 0)
    : null

const fillOf = (row: Row) => (row.detail as { fill?: Fill }).fill

/** What a position action did, as a row's operation: "close 25%", "set stop". */
function operation(action: {
  kind?: string
  percent?: number
  leverage?: number
  deltaUsd?: number
}): string {
  switch (action.kind) {
    case 'close':
      return (action.percent ?? 100) >= 100 ? 'close position' : `close ${action.percent}%`
    case 'stop':
      return 'set stop'
    case 'target':
      return 'set target'
    case 'clearStop':
      return 'remove stop'
    case 'clearTarget':
      return 'remove target'
    case 'margin':
      return (action.deltaUsd ?? 0) >= 0 ? 'add margin' : 'remove margin'
    case 'leverage':
      return `leverage ${action.leverage}x`
    default:
      return action.kind ?? 'trade'
  }
}

/** What a position action did, in the past tense, for a row that it happened: "Closed 25%", "Stop set". */
function doneWords(action: {
  kind?: string
  percent?: number
  deltaUsd?: number
  leverage?: number
}): string {
  switch (action.kind) {
    case 'close':
      return (action.percent ?? 100) >= 100 ? 'Closed all of' : `Closed ${action.percent}%`
    case 'stop':
      return 'Stop set:'
    case 'target':
      return 'Target set:'
    case 'clearStop':
      return 'Stop removed:'
    case 'clearTarget':
      return 'Target removed:'
    case 'margin':
      return `${(action.deltaUsd ?? 0) >= 0 ? 'Added' : 'Removed'} $${Math.abs(action.deltaUsd ?? 0)} margin:`
    case 'leverage':
      return `Leverage ${action.leverage}x:`
    default:
      return cap(operation(action))
  }
}

/**
 * One event, every line inside the lens's budget: a list row leaves room for
 * the pointer and its age ("▶ 12m "), a record line is 40 characters.
 */
function event(row: Row, look: ActivityLookups, now: number): LensActivity {
  const item = eventWords(row, look, now)
  return {
    ...item,
    row: fitLine(item.row, 34),
    lines: item.lines.map((line) => fitLine(line)),
    // Its app, so that app's History on the lens lists it.
    ...(row.connectionId ? { app: row.connectionId } : {}),
  }
}

function eventWords(row: Row, look: ActivityLookups, now: number): LensActivity {
  const detail = row.detail as Record<string, unknown>
  // The account as it was named when this happened; older events name it from the accounts now.
  const where =
    typeof detail.account === 'string'
      ? detail.account
      : look.account(row.connectionId, row.venue as VenueId | null)
  const status = row.status
  // The event's own network and account, whatever is being browsed now.
  const base = {
    id: row.id,
    at: row.createdAt.getTime(),
    status,
    ...(row.mode ? { mode: row.mode as Mode } : {}),
    account: where,
  }

  if (row.kind === 'fill') {
    const fill = fillOf(row)
    if (!fill)
      return {
        ...base,
        kind: 'fill',
        row: row.summary.slice(0, 40),
        head: 'Fill',
        lines: [...wrap(row.summary), where].slice(0, 3),
      }
    const holding = fill.outcome ? undefined : look.holding(row.connectionId, fill.market)
    // A stop or target that fired, or a liquidation: its own sentence, with what it made or lost.
    const trigger = triggerOf(detail)
    if (trigger) {
      const side = typeof detail.side === 'string' ? detail.side : (fill.positionSide ?? '')
      const at = typeof detail.triggerPrice === 'number' ? detail.triggerPrice : fill.price
      const pnl = typeof detail.pnlUsd === 'number' ? detail.pnlUsd : null
      const money = pnl !== null ? `P/L ${signedUsd(pnl)}` : formatUsd(fill.size * fill.price)
      const head = trigger === 'liquidation' ? 'Liquidated' : `${cap(trigger)} hit`
      const what = trigger === 'liquidation' ? 'liquidated' : `${trigger} hit`
      return {
        ...base,
        kind: 'fill',
        row: `${head}: ${fill.market} ${side}${D}${money}`,
        head,
        lines: [
          `${fill.market} ${side} ${what} at $${formatUsdPrice(at)}`,
          fitFirst([
            `${exactQty(fill.size)} ${fill.market} closed${D}${money}`,
            `${exactQty(fill.size)} closed${D}${money}`,
          ]),
          where,
        ],
        ...(holding ? { cardId: holding } : {}),
      }
    }
    const pnl = fillPnl(fill)
    return {
      ...base,
      kind: 'fill',
      row: fillRow(fill),
      head: 'Order filled',
      lines: [
        fillEffectLine(fill),
        `${fillLine(fill)}${dollars(fill)}`,
        [pnl !== null ? `P/L ${signedUsd(pnl)}` : clock(fill.at), where].join(D),
      ],
      ...(holding ? { cardId: holding } : {}),
    }
  }

  if (row.kind === 'shortcut') {
    const coin = typeof detail.coin === 'string' ? detail.coin : ''
    const op = typeof detail.op === 'string' ? detail.op : ''
    const label = typeof detail.label === 'string' ? detail.label : ''
    const name = typeof detail.name === 'string' ? detail.name : 'Shortcut'
    const reason = typeof detail.reason === 'string' ? detail.reason : ''
    const cardId = typeof detail.cardId === 'string' ? detail.cardId : undefined
    const expiresAt = typeof detail.expiresAt === 'number' ? detail.expiresAt : undefined
    const what = typeof detail.what === 'string' ? detail.what : ''
    const head = (coin && op ? `${coin} ${op.split(' ')[0]}` : name).slice(0, 24)
    // "close 25% NEAR": what it proposed, as the rows say it.
    const proposed = coin && op ? `${op} ${coin}` : name
    // Waiting for its yes: Activity opens its frame while the deadline lasts ("Waiting: close 25% NEAR · 24s").
    if (status === 'proposed' && cardId && expiresAt && expiresAt > now) {
      return {
        ...base,
        kind: 'shortcut',
        row: proposed,
        head,
        lines: [`Waiting: ${proposed}`, (label || what).slice(0, 60), where],
        proposal: { cardId, expiresAt },
      }
    }
    const expired = status === 'expired' || status === 'proposed'
    // What the run did, in the Result's own words and money (set when it ran).
    const ran = Array.isArray(detail.result) ? (detail.result as string[]) : null
    const ranUsd = typeof detail.valueUsd === 'number' ? `${D}${formatUsd(detail.valueUsd)}` : ''
    // Round 3: every row a short sentence; past tense when it happened, a status when it didn't.
    const rowText =
      status === 'skipped'
        ? `Skipped: ${proposed}`
        : expired
          ? `Expired: ${proposed}`
          : status === 'filled'
            ? `${name}: done${ranUsd}`
            : status === 'failed'
              ? `${name}${D}failed`
              : status === 'partial'
                ? `${name}${D}partly done`
                : name
    const lines =
      status === 'skipped'
        ? [`Skipped: ${proposed}`, `${label || op}${D}nothing sent`, where]
        : expired
          ? [`Expired: ${proposed}`, 'No answer in time · nothing sent', where]
          : status === 'filled'
            ? ran
              ? ran.slice(0, 3)
              : [`${name}: done`, label || what, where]
            : status === 'failed'
              ? [`${name}: not done`, reason || what, where]
              : status === 'partial'
                ? ran
                  ? [`${name}: partly done`, ...ran.slice(1, 3)]
                  : [`${name}: partly done`, reason || what, where]
                : [name, what || row.summary, (typeof detail.rule === 'string' ? detail.rule : '') || where]
    return {
      ...base,
      status: status === 'proposed' ? 'expired' : status,
      kind: 'shortcut',
      row: rowText,
      head,
      lines: lines
        .filter(Boolean)
        .map((l) => l.slice(0, 60))
        .slice(0, 3),
    }
  }

  const action = detail.action as
    | { kind?: string; instrument?: string; side?: string; percent?: number }
    | undefined
  if (action?.instrument) {
    // "BTC/USDT:USDT" (an exchange's) is BTC; "xyz:TSLA" (a Hyperliquid builder market) is TSLA.
    const coin = action.instrument.includes('/')
      ? (action.instrument.split('/')[0] ?? action.instrument)
      : action.instrument.includes(':')
        ? action.instrument.split(':').pop()!
        : action.instrument
    const op = operation(action)
    const result = (detail.lines as string[] | undefined) ?? []
    const holding = look.holding(row.connectionId, action.instrument, action.side)
    const name = `${coin}${action.side ? ` ${action.side}` : ''}`
    const outcome = detail.outcome as
      | { size?: number; price?: number; valueUsd?: number; pnlUsd?: number; pnlAfterFees?: boolean }
      | undefined
    const [headline = '', ...said] = row.summary.split(D)
    // Refused before sending ("Not sent") is not the venue saying no ("rejected").
    const refusal = /^not sent/i.test(headline) ? 'not sent' : 'rejected'
    const price = (action as { price?: number }).price
    let rowText: string
    let lines: string[]
    if (row.status === 'done') {
      const did = doneWords(action)
      const what = `${did} ${coin}`
      rowText =
        action.kind === 'close' && outcome?.valueUsd !== undefined
          ? `${what}${D}${formatUsd(outcome.valueUsd)}`
          : (action.kind === 'stop' || action.kind === 'target') && price !== undefined
            ? `${what} at $${formatMarketPrice(price)}`
            : what
      lines =
        action.kind === 'close' && outcome?.size !== undefined && outcome.price !== undefined
          ? [
              `${(action.percent ?? 100) >= 100 ? 'Closed all of' : `Closed ${action.percent}% of`} ${name}`,
              fitFirst([
                `${exactQty(outcome.size)} ${coin} at $${formatUsdPrice(outcome.price)}${D}${formatUsd(outcome.valueUsd ?? outcome.size * outcome.price)}`,
                `${exactQty(outcome.size)} ${coin}${D}${formatUsd(outcome.valueUsd ?? outcome.size * outcome.price)}`,
              ]),
              outcome.pnlUsd !== undefined
                ? withAccount(
                    outcome.pnlAfterFees
                      ? `P/L ${signedUsd(outcome.pnlUsd)} after fees`
                      : `Est. P/L ${signedUsd(outcome.pnlUsd)}`,
                    where,
                  )
                : where,
            ]
          : // A stop or target keeps its money lines ("All 420 NEAR · ~$1,264", "If hit: …"), then where.
            withWhere([headline, ...result.slice(0, 2)], where)
    } else if (row.status === 'partial') {
      rowText = `${cap(op)} ${coin}${D}partly filled`
      lines = withWhere([`${cap(op)} of ${name}: partly filled`, ...result.slice(0, 2)], where)
    } else {
      rowText = `${cap(op)} ${coin}${D}${refusal}`
      lines = [
        `${cap(op)} of ${name}: ${refusal}`,
        said.join(D) || result[0] || '',
        refusal === 'rejected' ? withAccount('Nothing filled', where) : where,
      ]
    }
    return {
      ...base,
      kind: 'trade',
      row: rowText,
      head: `${coin} ${op.split(' ')[0]}`.slice(0, 24),
      lines: lines.filter(Boolean).map((l) => fitFirst([l])),
      ...(holding ? { cardId: holding } : {}),
    }
  }

  const heads: Record<string, string> = {
    alert: 'Alert',
    call: 'Trade call',
    swap: 'Swap',
    send: 'Send',
    transfer: 'Move',
    open: 'Trade',
    bulk: 'Perps',
    cancel: 'Cancel',
    bet: 'Bet',
  }
  // An order still resting at the app opens its own card (Cancel) from this record.
  const ref = detail.venueRef ?? detail.orderId
  const orderId = typeof ref === 'string' || typeof ref === 'number' ? String(ref) : undefined
  const order = orderId ? look.order?.(row.connectionId, orderId) : undefined
  return {
    ...base,
    kind: row.kind.slice(0, 16),
    row: (row.summary.split(D)[0] ?? row.summary).slice(0, 40),
    head: heads[row.kind] ?? cap(row.kind).slice(0, 24),
    lines: [...wrap(row.summary), where].slice(0, 3),
    ...(order ? { cardId: order } : {}),
  }
}

/** "14:02", in the server's time (the record's header already says how long ago). */
function clock(at: number): string {
  return new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/**
 * A run of fills in a row (nothing else between them) as one batch:
 * "12 ETH fills", or "12 fills · 3 coins". One fill stays itself.
 */
function batch(fills: LensActivity[], rows: Row[], capped: boolean): LensActivity {
  if (fills.length === 1 && !capped) return fills[0]!
  const newest = fills[0]!
  const oldest = fills[fills.length - 1]!
  // A run cut off by the page's end has more fills before it: "160+".
  const count = `${fills.length}${capped ? '+' : ''}`
  const coins = new Set(rows.map((r) => fillOf(r)?.market ?? ''))
  const one = coins.size === 1 ? [...coins][0] : null
  const latest = rows[0] ? fillOf(rows[0]) : undefined
  const accounts = new Set(fills.map((f) => f.account))
  // What the batch came to, in coin and dollars, buys and sells apart.
  const all = rows.map(fillOf).filter((f): f is Fill => Boolean(f))
  const add = (side: 'buy' | 'sell', of: (f: Fill) => number) =>
    all.reduce((sum, f) => (f.side === side ? sum + of(f) : sum), 0)
  const bought = add('buy', (f) => f.size)
  const sold = add('sell', (f) => f.size)
  const boughtUsd = add('buy', (f) => f.valueUsd ?? 0)
  const soldUsd = add('sell', (f) => f.valueUsd ?? 0)
  const total = boughtUsd + soldUsd
  return {
    // Named by its first fill, so it keeps its place in the list while newer fills join it.
    id: `fills:${oldest.id}`,
    at: newest.at,
    kind: 'fills',
    status: 'done',
    ...(newest.mode ? { mode: newest.mode } : {}),
    ...(accounts.size === 1 && newest.account ? { account: newest.account } : {}),
    ...(new Set(fills.map((f) => f.app)).size === 1 && newest.app ? { app: newest.app } : {}),
    row: one
      ? fitFirst(
          [
            `${count} ${one} orders filled${D}${formatUsd(total)}`,
            `${count} ${one} orders${D}${formatUsd(total)}`,
            `${count} orders${D}${formatUsd(total)}`,
          ],
          ROW_CHARS,
        )
      : fitFirst(
          [`${count} orders filled${D}${coins.size} coins`, `${count} orders${D}${coins.size} coins`],
          ROW_CHARS,
        ),
    head: 'Orders filled',
    lines: [
      one
        ? fitFirst([`${count} ${one} orders filled outside Soba`, `${count} ${one} orders filled`])
        : `${count} orders filled on ${coins.size} coins`,
      one && bought + sold > 0
        ? bought > 0 && sold > 0
          ? fitFirst([
              `Bought ${formatUsd(boughtUsd)}${D}sold ${formatUsd(soldUsd)} in all`,
              `Bought ${formatUsd(boughtUsd)}${D}sold ${formatUsd(soldUsd)}`,
            ])
          : fitFirst([
              `${bought > 0 ? 'Bought' : 'Sold'} ${exactQty(bought || sold)} ${one}${D}${formatUsd(total)} in all`,
              `${bought > 0 ? 'Bought' : 'Sold'} ${exactQty(bought || sold)} ${one}${D}${formatUsd(total)}`,
              `${bought > 0 ? 'Bought' : 'Sold'} ${formatUsd(total)} of ${one}`,
            ])
        : latest
          ? fitFirst([`Latest: ${low(fillRow(latest))}`, `Latest: ${low(fillRow(latest)).split(D)[0]}`])
          : '',
      accounts.size === 1 ? withAccount('Outside Soba', newest.account ?? '') : `${accounts.size} accounts`,
    ].filter(Boolean),
    count: fills.length,
    fills: fills.slice(0, 40).map((f) => ({ id: f.id, at: f.at, text: f.row })),
  }
}

/** Pages of only housekeeping read past before showing an empty page. */
const EMPTY_PAGES_SKIPPED = 4

/**
 * Where a page ends, per stream (events, fills): the last row it showed, as
 * time and id. Missing: from the newest (nothing of it shown yet). Null: done.
 */
export interface Cursor {
  e?: [number, string] | null
  f?: [number, string] | null
}

function readCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as Cursor
  } catch {
    return null
  }
}

/**
 * One page of the lens's Activity, newest first. Events and fills are read
 * apart, each from its own cursor (time, then id, so rows with the same time
 * are never skipped), so a bot's fills never push the wearer's own actions
 * off the page and paging never jumps over either.
 */
export async function lensActivity(
  userId: string,
  mode: Mode,
  look: ActivityLookups,
  cursorRaw?: string,
): Promise<{ items: LensActivity[]; more: boolean; cursor?: string }> {
  let cursor = readCursor(cursorRaw)
  const after = (c: [number, string] | null | undefined) =>
    c ? { after: { at: new Date(c[0]), id: c[1] } } : {}
  // A page of only housekeeping (connects, approvals) shows nothing: read on, a few pages at most.
  for (let tries = 0; ; tries++) {
    // A stream the previous page finished (null) has nothing older.
    const [events, fillRows] = await Promise.all([
      cursor && cursor.e === null
        ? Promise.resolve([])
        : listActivity(userId, { mode, limit: EVENTS_PER_PAGE, fills: 'none', ...after(cursor?.e) }),
      cursor && cursor.f === null
        ? Promise.resolve([])
        : listActivity(userId, { mode, limit: ROWS_PER_PAGE, fills: 'only', ...after(cursor?.f) }),
    ])
    const page = activityPage(events, fillRows, look, Date.now(), cursor)
    if (page.items.length || !page.cursor || tries >= EMPTY_PAGES_SKIPPED) return page
    cursor = readCursor(page.cursor)
  }
}

/**
 * A page from its two reads (pure: what the lens shows, and where the next
 * page starts). Events are kept whole; runs of fills become batches.
 */
export function activityPage(
  events: Row[],
  fillRows: Row[],
  look: ActivityLookups,
  now: number,
  cursor: Cursor | null,
): { items: LensActivity[]; more: boolean; cursor?: string } {
  const shown = events.filter((row) => !QUIET.has(row.kind))
  const rows = [...shown, ...fillRows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  // The run holding the oldest fill read has more before it when the read was full: "160+".
  const fillsFull = fillRows.length >= ROWS_PER_PAGE
  const oldestFill = fillRows[fillRows.length - 1]?.id
  /** Each item with the oldest row it stands for, so the next page starts right after it. */
  const built: { item: LensActivity; last: Row; fill: boolean }[] = []
  let run: { events: LensActivity[]; rows: Row[] } = { events: [], rows: [] }
  const flush = () => {
    const capped = fillsFull && run.rows.some((r) => r.id === oldestFill)
    const last = run.rows[run.rows.length - 1]
    if (run.events.length && last) built.push({ item: batch(run.events, run.rows, capped), last, fill: true })
    run = { events: [], rows: [] }
  }
  for (const row of rows) {
    const item = event(row, look, now)
    if (row.kind === 'fill' && isTrigger(row)) {
      // Still the fills stream (for paging), but never batched: a stop hit changed the wearer's money.
      flush()
      built.push({ item, last: row, fill: true })
      continue
    }
    if (row.kind === 'fill') {
      // A quiet gap ends a run: fills an hour apart aren't one burst.
      const prev = run.events[run.events.length - 1]
      if (prev && prev.at - item.at > FILL_RUN_GAP_MS) flush()
      run.events.push(item)
      run.rows.push(row)
      continue
    }
    flush()
    built.push({ item, last: row, fill: false })
  }
  flush()
  const kept = built.slice(0, LENS.activityKept)
  const dropped = built.slice(LENS.activityKept)
  /**
   * Where a stream's next page starts. Some of it didn't fit: right after the
   * last of it shown, or where this page started when none of it was (never
   * "finished": that's what hid older fills behind a page of newer events).
   * All of it fit: past the oldest row read (quiet ones too), or finished
   * (null) when the read wasn't full.
   */
  const edge = (fill: boolean, read: Row[], full: boolean): [number, string] | null | undefined => {
    if (dropped.some((b) => b.fill === fill)) {
      const last = [...kept].reverse().find((b) => b.fill === fill)?.last
      return last ? [last.createdAt.getTime(), last.id] : fill ? cursor?.f : cursor?.e
    }
    const oldest = read[read.length - 1]
    return full && oldest ? [oldest.createdAt.getTime(), oldest.id] : null
  }
  const next: Cursor = {
    e: edge(false, events, events.length >= EVENTS_PER_PAGE),
    f: edge(true, fillRows, fillsFull),
  }
  const more = next.e !== null || next.f !== null
  return { items: kept.map((b) => b.item), more, ...(more ? { cursor: JSON.stringify(next) } : {}) }
}
