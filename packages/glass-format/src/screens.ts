import {
  type Card,
  type CardLine,
  GLYPH,
  type GlassView,
  LENS,
  type LensActivity,
  type LensIcon,
} from '@soba/core'
import { cardView, type FitFn, formatAge, lensSafe, modeLabel, type ViewContext } from './index'
import { sparkText } from './pictures'

/**
 * The screens that organise the lens (final spec, context/qa/lens-ux-review).
 * Each answers one question; its last line names what Tap does and how to get
 * back, in both tip modes:
 *
 *   Home        how am I doing?  P/L, then one row per holding, riskiest first
 *   Detail      how is this one? its risk in words, its chart below
 *   More        everything else  Activity, Watchlist, Accounts, Glasses, help
 *   Frames      something now    a proposal (Skip first) or a notice (Done first)
 *   Activity    what happened    pending requests, then events, newest first
 *   While away  since you looked a summary on entry
 *   How to use  every gesture    three pages
 *
 * Pure functions, like the rest of glass-format: the plugin renders their
 * output, and the website's mirror and landing draw the very same text.
 */

const DOT = ` ${GLYPH.dot} `
const fitOf = (ctx: ViewContext): FitFn => ctx.fit ?? ((text) => text)
const pointer = (on: boolean) => (on ? GLYPH.pointer : '  ')
const join = (...parts: (string | undefined | false)[]) => parts.filter(Boolean).join(DOT)

/** The hint line. Full and short tips are the same now: both keep the action and the way back. */
const tip = (ctx: ViewContext, text: string) => fitOf(ctx)(text, 'hint')

/** True when `text` fits its slot without being cut. */
const fits = (ctx: ViewContext, text: string, slot: 'header' | 'body') =>
  text.length <= (slot === 'header' ? 32 : 40) && fitOf(ctx)(text, slot) === (ctx.fit ? lensSafe(text) : text)

/** Which part of a list shows: "1-4/9", only when there's more than one page. */
export function pageOf(selected: number, count: number): { start: number; label: string } {
  const start = Math.floor(Math.max(0, selected) / LENS.pageRows) * LENS.pageRows
  if (count <= LENS.pageRows) return { start: 0, label: '' }
  const end = Math.min(count, start + LENS.pageRows)
  return { start, label: `${start + 1}-${end}/${count}` }
}

/** "24s left" from a server-owned deadline (never below zero). */
export function secondsLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.ceil((expiresAt - now) / 1000))
}

// ── Home ────────────────────────────────────────────────────────────────────

/** What Home lists, in order: the paused-alerts row (to resume) first, then the ranked rows, then More. */
export type HomeEntry = { k: 'resume'; card: Card } | { k: 'row'; card: Card } | { k: 'more' }

export function homeEntries(deck: Card[]): HomeEntry[] {
  const session = deck.find((c) => c.kind === 'session')
  const rows = deck
    .filter((c) => c.row)
    .sort((a, b) => (a.row?.rank ?? 0) - (b.row?.rank ?? 0))
    .map((card): HomeEntry => ({ k: 'row', card }))
  const head: HomeEntry[] = session?.actions.length ? [{ k: 'resume', card: session }] : []
  return [...head, ...rows, { k: 'more' }]
}

/** The stable id of a Home entry, so a re-rank never moves the pointer to another holding. */
export function entryId(entry: HomeEntry | undefined): string | undefined {
  if (!entry) return undefined
  return entry.k === 'more' ? 'more' : entry.k === 'resume' ? 'resume' : entry.card.id
}

/** Most a body line may hold, counting the pointer and a sparkline (final spec, "Display and wording"). */
const BODY_CHARS = 40

/**
 * One Home row: "▶ BTC short · +2.5% on margin", with its hour of price beside
 * it when the whole row still fits. The words always win: a row that needs the
 * room loses its sparkline, never "no stop" or "on margin".
 */
export function homeRow(card: Card, selected: boolean, ctx: ViewContext): CardLine {
  const text = `${pointer(selected)} ${card.row?.text ?? card.title}`
  const tone = selected || card.row?.needs ? 'bright' : 'normal'
  const trail = card.kind === 'position' && card.chart ? sparkText(card.chart) : ''
  const roomy =
    trail && text.length + 2 + trail.length <= BODY_CHARS && fits(ctx, `${text}  ${trail}`, 'body')
  return { text: fitOf(ctx)(text, 'body'), tone, ...(roomy ? { trail } : {}) }
}

/** Home's right header: the page, or why the numbers can't be trusted. */
function homeRight(session: Card | undefined, page: string, ctx: ViewContext): string {
  if (!ctx.connected) return 'OFFLINE'
  const base = session ? cardView(session, ctx) : null
  if (base && base.freshness !== 'live') return base.headerRight
  return page
}

export function homeView(deck: Card[], selected: number, ctx: ViewContext): GlassView {
  const fit = fitOf(ctx)
  const session = deck.find((c) => c.kind === 'session')
  const entries = homeEntries(deck)
  const rows = entries.filter((e) => e.k === 'row')
  const mode = modeLabel(session?.mode, session?.readOnlyDemo)
  const freshness = ctx.connected ? (session ? cardView(session, ctx).freshness : 'live') : 'offline'
  const { start, label } = pageOf(selected, entries.length)
  const hintFor = (entry: HomeEntry | undefined) =>
    tip(
      ctx,
      entry?.k === 'more'
        ? 'Tap: more · Double-tap: exit'
        : entry?.k === 'resume'
          ? 'Tap: review · Double-tap: exit'
          : 'Tap: open · Double-tap: exit',
    )

  // Nothing to rank (no accounts, or nothing open): the session's own words, then More.
  if (rows.length === 0) {
    const words = (session?.body ?? []).slice(0, LENS.pageRows - entries.length)
    const lines = entries.map(
      (e, i): CardLine =>
        e.k === 'more'
          ? { text: fit(`${pointer(i === selected)} More`, 'body'), tone: i === selected ? 'bright' : 'dim' }
          : {
              text: fit(`${pointer(i === selected)} ${e.card.actions[0]?.label ?? ''}`, 'body'),
              tone: 'bright',
            },
    )
    return {
      // The same header as a full Home: the network and its P/L, or that it's unavailable.
      headerLeft: fit(
        mode ? join(mode, session?.stat ? `P/L ${session.stat}` : 'P/L unavailable') : 'Soba',
        'header',
      ),
      headerRight: homeRight(session, '', ctx),
      body: [...words.map((l) => ({ ...l, text: fit(l.text, 'body') })), ...lines],
      hint: hintFor(entries[selected]),
      freshness,
    }
  }

  const pnl = session?.stat ? `P/L ${session.stat}` : 'P/L unavailable'
  const near = rows.filter((e) => e.card.row?.nearLiq).length
  const summary = join(mode, pnl)
  const risk = `${near} near liq`
  const header =
    near > 0
      ? ([join(summary, risk), `${summary}, ${risk}`, join(mode, risk)].find((text) =>
          fits(ctx, text, 'header'),
        ) ?? mode)
      : summary
  const body = entries.slice(start, start + LENS.pageRows).map((e, i): CardLine => {
    const on = start + i === selected
    if (e.k === 'more') return { text: fit(`${pointer(on)} More`, 'body'), tone: on ? 'bright' : 'dim' }
    if (e.k === 'resume')
      return {
        text: fit(`${pointer(on)} ${e.card.actions[0]?.label ?? 'Alerts paused · resume'}`, 'body'),
        tone: 'bright',
      }
    return homeRow(e.card, on, ctx)
  })
  return {
    // The danger count only when it fits beside P/L and the network.
    headerLeft: fit(header, 'header'),
    headerRight: homeRight(session, label, ctx),
    body,
    hint: hintFor(entries[selected]),
    freshness,
  }
}

// ── Detail and group cards ──────────────────────────────────────────────────

/** What Tap does on a card, and the way back: "Tap: actions · Double-tap: home". */
export function cardHint(card: Card, siblings: number, back: 'home' | 'back'): string {
  if (card.id === 'demo' && card.hint) return card.hint
  const out = back === 'home' ? 'Double-tap: home' : 'Double-tap: back'
  if (card.actions.length > 1) return `Tap: actions${DOT}${out}`
  if (card.actions.length === 1) return `Tap: review${DOT}${out}`
  return siblings > 1 ? `Swipe: next${DOT}${out}` : out
}

/**
 * One holding opened. Its risk stays in words on the first two lines; the
 * chart (when the renderer draws images) takes the band below. Without a
 * chart, all four text lines show. Swipes move to the next holding.
 */
export function detailView(
  card: Card,
  at: { index: number; count: number },
  ctx: ViewContext,
  back: 'home' | 'back' = 'home',
): GlassView {
  const base = cardView(card, ctx)
  const picture = ctx.pictures ? card.chart : undefined
  return {
    ...base,
    ...(picture ? { body: base.body.slice(0, 2), picture, textOnly: base.body } : {}),
    hint: tip(ctx, cardHint(card, at.count, back)),
  }
}

/** A card inside a More group (a watched coin, an account). */
export function groupCardView(card: Card, at: { index: number; count: number }, ctx: ViewContext): GlassView {
  return { ...cardView(card, ctx), hint: tip(ctx, cardHint(card, at.count, 'back')) }
}

// ── More ────────────────────────────────────────────────────────────────────

export interface MoreItem {
  key: string
  label: string
}

export function moreView(items: MoreItem[], selected: number, mode: string, ctx: ViewContext): GlassView {
  const fit = fitOf(ctx)
  const { start, label } = pageOf(selected, items.length)
  return {
    headerLeft: fit(join('More', mode), 'header'),
    headerRight: ctx.connected ? label : 'OFFLINE',
    body: items.slice(start, start + LENS.pageRows).map((item, i) => {
      const on = start + i === selected
      return { text: fit(`${pointer(on)} ${item.label}`, 'body'), tone: on ? 'bright' : 'normal' }
    }),
    hint: tip(ctx, 'Tap: open · Double-tap: home'),
    freshness: ctx.connected ? 'live' : 'offline',
  }
}

// ── Frames: proposals and notices ───────────────────────────────────────────

/** A proposal asks for a trade (Skip first); anything else is a notice (Done first). */
export const isProposal = (card: Card) => Boolean(card.skip)

/** The two choices on a frame, the safe one first. The lines above already say what the trade is. */
export function alertChoices(card: Card): string[] {
  if (isProposal(card)) return ['Skip this trade', 'Review this trade']
  if (card.status === 'expired' || card.status === 'handled') return ['Done', 'View in Activity']
  return ['Done', card.opens ? 'View position' : 'View in Activity']
}

const FRAME_HINTS: Record<string, string> = {
  'Skip this trade': 'Tap: skip · Double-tap: back',
  'Review this trade': 'Tap: review · Double-tap: back',
  Done: 'Tap: done · Double-tap: back',
  'View in Activity': 'Tap: activity · Double-tap: back',
  'View position': 'Tap: position · Double-tap: back',
}

/**
 * A choice on a screen that also has words (frames, notices, records): it
 * always carries a marker, ▶ selected and ▷ not, so it never reads as text.
 */
const choiceLine = (label: string, on: boolean) => `${on ? GLYPH.pointer : GLYPH.choice} ${label}`

/**
 * A frame takes over the lens: two lines of what and why, then two choices,
 * the safe one (Skip, Done) selected. A proposal's right header counts down
 * its server deadline; a notice's says how old it is.
 */
export function alertView(card: Card, selected: number, ctx: ViewContext): GlassView {
  const fit = fitOf(ctx)
  const choices = alertChoices(card)
  const info = card.body
    .slice(0, 2)
    .map((l, i) => ({ ...l, text: fit(l.text, 'body'), tone: i === 0 ? ('bright' as const) : l.tone }))
  while (info.length < 2) info.push({ text: '', tone: 'dim' })
  const lines = choices.map(
    (label, i): CardLine => ({
      text: fit(choiceLine(label, i === selected), 'body'),
      tone: i === selected ? 'bright' : 'normal',
    }),
  )
  const right =
    card.expiresAt !== undefined && isProposal(card)
      ? `${secondsLeft(card.expiresAt, ctx.now)}s left`
      : card.status === 'expired'
        ? 'expired'
        : formatAge(Math.max(0, ctx.now - (card.asOf ?? ctx.now)))
  const chosen = choices[selected] ?? ''
  return {
    // A long shortcut name gives way before the network does: "Shortcut · TEST".
    headerLeft: fit(
      fits(ctx, join(card.title, modeLabel(card.mode, card.readOnlyDemo)), 'header')
        ? join(card.title, modeLabel(card.mode, card.readOnlyDemo))
        : join(
            isProposal(card) ? 'Shortcut' : card.title.slice(0, 20),
            modeLabel(card.mode, card.readOnlyDemo),
          ),
      'header',
    ),
    headerRight: right,
    body: [...info, ...lines],
    hint: tip(ctx, FRAME_HINTS[chosen] ?? 'Tap: review · Double-tap: back'),
    freshness: 'live',
    // What it's about at a glance, beside the two lines that say it.
    ...(ctx.pictures && card.icon ? { icon: card.icon as LensIcon } : {}),
  }
}

/** A proposal that ran out (or was answered elsewhere) while in front: it says so, Done first. */
export function closedFrame(card: Card, reason: 'expired' | 'handled'): Card {
  return {
    id: card.id,
    kind: 'alert',
    title: card.title,
    mode: card.mode,
    asOf: card.asOf,
    body:
      reason === 'expired'
        ? [
            { text: 'Request expired · nothing sent', tone: 'bright' },
            { text: 'Saved in Activity', tone: 'normal' },
          ]
        : [
            { text: 'Handled elsewhere · see Activity', tone: 'bright' },
            { text: '', tone: 'dim' },
          ],
    actions: [],
    status: reason,
  }
}

// ── Activity ────────────────────────────────────────────────────────────────

/** A row of the Activity list: an event, or the way to the page before. */
export type ActivityEntry = { k: 'event'; item: LensActivity } | { k: 'older' }

/** A proposal still waiting: "NEAR close 25% · 24s left". */
export const isPending = (item: LensActivity, now: number) =>
  Boolean(item.proposal && item.proposal.expiresAt > now && item.status === 'proposed')

function activityRow(item: LensActivity, now: number): string {
  if (item.proposal && isPending(item, now))
    return `Waiting: ${item.row}${DOT}${secondsLeft(item.proposal.expiresAt, now)}s`
  return `${formatAge(Math.max(0, now - item.at))} ${item.row}`
}

export function activityView(
  entries: ActivityEntry[],
  selected: number,
  mode: string,
  ctx: ViewContext,
  loading = false,
): GlassView {
  const fit = fitOf(ctx)
  const header = fit(join('Activity', mode), 'header')
  if (entries.length === 0) {
    return {
      headerLeft: header,
      headerRight: '',
      body: [
        { text: 'No activity yet', tone: 'normal' },
        { text: 'Trades and skipped requests appear here', tone: 'dim' },
        { text: 'Older records are on the website', tone: 'dim' },
      ],
      hint: tip(ctx, 'Double-tap: back'),
      freshness: 'live',
    }
  }
  const { start, label } = pageOf(selected, entries.length)
  const chosen = entries[selected]
  return {
    headerLeft: header,
    headerRight: loading ? 'Loading...' : label,
    body: entries.slice(start, start + LENS.pageRows).map((e, i): CardLine => {
      const on = start + i === selected
      const text = e.k === 'older' ? 'Older activity' : activityRow(e.item, ctx.now)
      return { text: fit(`${pointer(on)} ${text}`, 'body'), tone: on ? 'bright' : 'normal' }
    }),
    hint: tip(
      ctx,
      chosen?.k === 'event' && !isPending(chosen.item, ctx.now)
        ? 'Tap: details · Double-tap: back'
        : 'Tap: open · Double-tap: back',
    ),
    freshness: 'live',
  }
}

/** The one choice an Activity record may offer. */
export type RecordChoice = 'position' | 'fills' | null

export function recordChoice(item: LensActivity, holdingOpen: boolean): RecordChoice {
  if (item.fills && item.fills.length > 1) return 'fills'
  return item.cardId && holdingOpen ? 'position' : null
}

/** One event, up to three lines, and View position or View fills when there is one. */
export function recordView(
  item: LensActivity,
  choice: RecordChoice,
  mode: string,
  ctx: ViewContext,
): GlassView {
  const fit = fitOf(ctx)
  const age = formatAge(Math.max(0, ctx.now - item.at))
  const lines: CardLine[] = item.lines.map((text, i) => ({
    text: fit(text, 'body'),
    tone: i === 0 ? 'bright' : 'normal',
  }))
  if (choice)
    lines.push({
      text: fit(choiceLine(choice === 'fills' ? 'View each order' : 'View position', true), 'body'),
      tone: 'bright',
    })
  return {
    headerLeft: fit(join(item.head, mode), 'header'),
    headerRight: age === 'now' ? 'now' : `${age} ago`,
    body: lines,
    hint: tip(
      ctx,
      choice === 'fills'
        ? 'Tap: orders · Double-tap: back'
        : choice === 'position'
          ? 'Tap: position · Double-tap: back'
          : 'Double-tap: back',
    ),
    freshness: 'live',
  }
}

/** A batch's fills, one per line, newest first. */
export function fillsView(item: LensActivity, selected: number, mode: string, ctx: ViewContext): GlassView {
  const fit = fitOf(ctx)
  const fills = item.fills ?? []
  // A long batch lists its newest fills; the rest are on the website, and the list says so.
  const rest = Math.max(0, (item.count ?? fills.length) - fills.length)
  const rows = [
    ...fills.map((f) => ({ text: `${formatAge(Math.max(0, ctx.now - f.at))} ${f.text}` })),
    ...(rest > 0 ? [{ text: `${rest} more on the website` }] : []),
  ]
  const { start, label } = pageOf(selected, rows.length)
  return {
    headerLeft: fit(join(item.head, mode), 'header'),
    headerRight: label,
    body: rows.slice(start, start + LENS.pageRows).map((r, i): CardLine => {
      const on = start + i === selected
      return { text: fit(`${pointer(on)} ${r.text}`, 'body'), tone: on ? 'bright' : 'normal' }
    }),
    hint: tip(ctx, rows.length > 1 ? 'Swipe: next · Double-tap: back' : 'Double-tap: back'),
    freshness: 'live',
  }
}

// ── While away ──────────────────────────────────────────────────────────────

/** On entry: what happened since you last looked. No row is selectable; Tap opens Activity. */
export function awayView(items: LensActivity[], mode: string, ctx: ViewContext): GlassView {
  const fit = fitOf(ctx)
  const shown = items.slice(0, items.length > LENS.pageRows ? LENS.pageRows - 1 : LENS.pageRows)
  const rest = items.length - shown.length
  return {
    headerLeft: fit(join('While away', mode), 'header'),
    headerRight: `${items.length} new`,
    body: [
      ...shown.map((n, i): CardLine => ({ text: fit(n.row, 'body'), tone: i === 0 ? 'bright' : 'normal' })),
      ...(rest > 0 ? [{ text: `${rest} more in Activity`, tone: 'dim' as const }] : []),
    ],
    hint: tip(ctx, 'Tap: activity · Double-tap: back'),
    freshness: 'live',
  }
}

// ── How to use ──────────────────────────────────────────────────────────────

export const HELP_PAGES: string[][] = [
  [
    'Swipe up/down: move',
    'Tap: open or review',
    'Double-tap: back; Home: exit',
    'Hold: speak; release: finish',
  ],
  [
    'Home strips: last 1h price',
    'Bet chart: last 24h price',
    'Trade review: Tap sends the order',
    'Proposal frame: Back skips trade',
  ],
  [
    'Liq means liquidation distance',
    'Activity keeps every event',
    'OS opens the glasses menu',
    'Use the phone for account setup',
  ],
]

export function helpView(page: number, ctx: ViewContext): GlassView {
  const fit = fitOf(ctx)
  const at = Math.min(Math.max(0, page), HELP_PAGES.length - 1)
  return {
    headerLeft: 'How to use',
    headerRight: `${at + 1}/${HELP_PAGES.length}`,
    body: (HELP_PAGES[at] ?? []).map((text) => ({ text: fit(text, 'body'), tone: 'normal' as const })),
    hint: tip(ctx, 'Swipe: pages · Double-tap: back'),
    freshness: 'live',
  }
}
