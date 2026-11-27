import {
  type Card,
  type CardEntry,
  type CardLine,
  GLYPH,
  type GlassView,
  LENS,
  type LensActivity,
  type LensIcon,
} from '@soba/core'
import { cardView, compactUsd, type FitFn, formatAge, lensSafe, modeLabel, type ViewContext } from './index'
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

/**
 * What Home lists, in order (`20-lens.md`, "The shape"): paused alerts (to
 * resume), Needs you (only when something is urgent), each connected app,
 * then Watchlist, Activity and More. With one app, Home is that app's home:
 * its own rows sit here directly.
 */
export type HomeEntry =
  | { k: 'resume'; card: Card }
  | { k: 'needs'; card: Card }
  | { k: 'app'; card: Card }
  | { k: 'entry'; card: Card; entry: CardEntry }
  | { k: 'watchlist' }
  | { k: 'activity' }
  | { k: 'more' }

/** The connected apps' homes, in the deck's order. */
export const appsOf = (deck: Card[]): Card[] => deck.filter((c) => c.kind === 'app')

export function homeEntries(deck: Card[]): HomeEntry[] {
  const session = deck.find((c) => c.kind === 'session')
  const needs = deck.find((c) => c.kind === 'needs')
  const apps = appsOf(deck)
  const head: HomeEntry[] = session?.actions.length ? [{ k: 'resume', card: session }] : []
  if (needs) head.push({ k: 'needs', card: needs })
  const only = apps.length === 1 ? apps[0] : undefined
  const middle: HomeEntry[] = only
    ? (only.entries ?? []).map((entry) => ({ k: 'entry', card: only, entry }))
    : apps.map((card) => ({ k: 'app', card }))
  return [...head, ...middle, { k: 'watchlist' }, { k: 'activity' }, { k: 'more' }]
}

/** The stable id of a Home entry, so a re-rank never moves the pointer to another row. */
export function entryId(entry: HomeEntry | undefined): string | undefined {
  if (!entry) return undefined
  switch (entry.k) {
    case 'resume':
    case 'needs':
    case 'watchlist':
    case 'activity':
    case 'more':
      return entry.k
    case 'app':
      return entry.card.id
    case 'entry':
      return entry.entry.id
  }
}

/** Most a body line may hold, counting the pointer and a sparkline (final spec, "Display and wording"). */
const BODY_CHARS = 40

/**
 * One holding's row: "▶ BTC long 6x · −$222 · stop $59,307", with its hour of
 * price beside it when the whole row still fits. The words always win.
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

/** "+$212K" · "−$38": a day's change, short. */
export function signedCompactUsd(value: number): string {
  if (Math.abs(value) < 0.5) return '$0'
  return `${value >= 0 ? '+' : '−'}${compactUsd(value)}`
}

/** The first header that fits, longest first. */
const firstFit = (ctx: ViewContext, options: string[]) =>
  options.find((text) => fits(ctx, text, 'header')) ?? options[options.length - 1] ?? ''

/** A row of a list screen: an entry's words, the pointer, brighter when it needs the wearer. */
function entryLine(text: string, on: boolean, ctx: ViewContext, tone: 'needs' | 'normal' | 'dim'): CardLine {
  return {
    text: fitOf(ctx)(`${pointer(on)} ${text}`, 'body'),
    tone: on || tone === 'needs' ? 'bright' : tone === 'dim' ? 'dim' : 'normal',
  }
}

/** What a Home or list row does on Tap, for the hint. */
function entryTap(entry: CardEntry | undefined): string | null {
  if (!entry?.go) return null
  switch (entry.go.to) {
    case 'pick':
      return 'Tap: choose'
    case 'action':
      return 'Tap: review'
    case 'say':
      return 'Tap: why'
    default:
      return 'Tap: open'
  }
}

export function homeView(deck: Card[], selected: number, ctx: ViewContext): GlassView {
  const session = deck.find((c) => c.kind === 'session')
  const entries = homeEntries(deck)
  const apps = appsOf(deck)
  const only = apps.length === 1 ? apps[0] : undefined
  const mode = modeLabel(session?.mode, session?.trying)
  const freshness = ctx.connected ? (session ? cardView(session, ctx).freshness : 'live') : 'offline'
  const today =
    typeof session?.todayUsd === 'number' ? `today ${signedCompactUsd(session.todayUsd)}` : undefined
  // "Real · $4.73M · today +$212K", or with one app "Hyperliquid · Real · $9,963 · today +$12".
  const who = only ? [only.title, mode] : [mode || 'Soba']
  const worth = only?.stat ?? session?.stat
  const header = firstFit(ctx, [join(...who, worth, today), join(...who, worth), join(...who)])
  const chosen = entries[selected]
  const exit = 'Double-tap: exit'
  const hint =
    chosen?.k === 'entry'
      ? entryTap(chosen.entry)
        ? `${entryTap(chosen.entry)} · ${exit}`
        : exit
      : chosen?.k === 'resume'
        ? `Tap: review · ${exit}`
        : `Tap: open · ${exit}`
  const line = (e: HomeEntry, on: boolean): CardLine => {
    switch (e.k) {
      case 'resume':
        return entryLine(e.card.actions[0]?.label ?? 'Alerts paused · resume', on, ctx, 'needs')
      case 'needs':
        return entryLine(e.card.row?.text ?? 'Needs you', on, ctx, 'needs')
      case 'app':
        return entryLine(
          e.card.row?.text ?? e.card.title,
          on,
          ctx,
          e.card.off ? 'dim' : e.card.row?.needs ? 'needs' : 'normal',
        )
      case 'entry':
        return entryLine(e.entry.text, on, ctx, e.entry.needs ? 'needs' : 'normal')
      case 'watchlist':
        return entryLine('Watchlist', on, ctx, 'normal')
      case 'activity':
        return entryLine('Activity', on, ctx, 'normal')
      case 'more':
        return entryLine('More', on, ctx, 'dim')
    }
  }
  // No app yet: the session's own words (connect one on the website) above the rows.
  const words =
    apps.length === 0 ? (session?.body ?? []).slice(0, Math.max(0, LENS.pageRows - entries.length)) : []
  const { start, label } = pageOf(selected, entries.length)
  return {
    headerLeft: fitOf(ctx)(header, 'header'),
    headerRight: homeRight(session, apps.length === 0 ? '' : label, ctx),
    body: [
      ...words.map((l) => ({ ...l, text: fitOf(ctx)(l.text, 'body') })),
      ...entries
        .slice(start, start + LENS.pageRows - words.length)
        .map((e, i) => line(e, start + i === selected)),
    ],
    hint: tip(ctx, hint),
    freshness,
  }
}

// ── Lists: an app's home, Needs you, New trade's coins, which app ──────────

export interface ListRow {
  text: string
  needs?: boolean
  dim?: boolean
  /** What Tap does on this row, for the hint ("Tap: choose"); none: it only informs. */
  tap?: string | null
}

/**
 * Any short list on the lens: a header (the first of `header` that fits),
 * rows with the pointer, a page count, and what Tap does on the row in front.
 */
export function listView(
  input: { header: string[]; rows: ListRow[]; selected: number; back: 'back' | 'exit'; card?: Card },
  ctx: ViewContext,
): GlassView {
  const { start, label } = pageOf(input.selected, input.rows.length)
  const chosen = input.rows[input.selected]
  const out = input.back === 'exit' ? 'Double-tap: exit' : 'Double-tap: back'
  const base = input.card ? cardView(input.card, ctx) : null
  return {
    headerLeft: fitOf(ctx)(firstFit(ctx, input.header), 'header'),
    headerRight: !ctx.connected ? 'OFFLINE' : base && base.freshness !== 'live' ? base.headerRight : label,
    body: input.rows.length
      ? input.rows
          .slice(start, start + LENS.pageRows)
          .map((r, i) =>
            entryLine(
              r.text,
              start + i === input.selected,
              ctx,
              r.needs ? 'needs' : r.dim ? 'dim' : 'normal',
            ),
          )
      : [{ text: 'Nothing here now', tone: 'dim' }],
    hint: tip(ctx, chosen?.tap ? `${chosen.tap} · ${out}` : out),
    freshness: ctx.connected ? (base?.freshness ?? 'live') : 'offline',
  }
}

/** An app's home: "Hyperliquid · Real · $9,963", then its rows. */
export function appView(card: Card, selected: number, ctx: ViewContext): GlassView {
  const mode = modeLabel(card.mode, card.trying)
  return listView(
    {
      header: [join(card.title, mode, card.stat), join(card.title, mode), card.title],
      rows: (card.entries ?? []).map((e) => ({ text: e.text, needs: e.needs, tap: entryTap(e) })),
      selected,
      back: 'back',
      card,
    },
    ctx,
  )
}

// ── Detail and group cards ──────────────────────────────────────────────────

/** What Tap does on a card, and the way back: "Tap: actions · Double-tap: home". */
export function cardHint(card: Card, siblings: number, back: 'home' | 'back'): string {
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
  // A call that can be copied: Skip leaves it in Needs you; Review opens its copies.
  if (card.kind === 'call' && card.status === undefined && card.actions.length > 1)
    return ['Skip this call', 'Review this call']
  if (card.status === 'expired' || card.status === 'handled') return ['Done', 'View in Activity']
  return ['Done', card.opens ? 'View position' : 'View in Activity']
}

const FRAME_HINTS: Record<string, string> = {
  'Skip this trade': 'Tap: skip · Double-tap: back',
  'Review this trade': 'Tap: review · Double-tap: back',
  'Skip this call': 'Tap: skip · Double-tap: back',
  'Review this call': 'Tap: review · Double-tap: back',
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
      ? `expires in ${secondsLeft(card.expiresAt, ctx.now)}s`
      : card.status === 'expired'
        ? 'expired'
        : formatAge(Math.max(0, ctx.now - (card.asOf ?? ctx.now)))
  const chosen = choices[selected] ?? ''
  return {
    // A long shortcut name gives way before the network does: "Shortcut · TEST".
    headerLeft: fit(
      fits(ctx, join(card.title, modeLabel(card.mode, card.trying)), 'header')
        ? join(card.title, modeLabel(card.mode, card.trying))
        : join(isProposal(card) ? 'Shortcut' : card.title.slice(0, 20), modeLabel(card.mode, card.trying)),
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
  /** One app's History ("History · Hyperliquid"), or every app's Activity. */
  app?: string,
): GlassView {
  const fit = fitOf(ctx)
  const header = fit(app ? join('History', app) : join('Activity', mode), 'header')
  if (entries.length === 0) {
    return {
      headerLeft: header,
      headerRight: '',
      body: [
        { text: app ? `Nothing on ${app} yet` : 'No activity yet', tone: 'normal' },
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
export type RecordChoice = 'position' | 'fills' | 'order' | null

export function recordChoice(item: LensActivity, holdingOpen: boolean): RecordChoice {
  if (item.fills && item.fills.length > 1) return 'fills'
  // An order still resting opens its own card (Cancel); a holding opens its Detail.
  if (item.cardId && holdingOpen && item.cardId.startsWith('order:')) return 'order'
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
      text: fit(
        choiceLine(
          choice === 'fills' ? 'View each order' : choice === 'order' ? 'View order' : 'View position',
          true,
        ),
        'body',
      ),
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
          : choice === 'order'
            ? 'Tap: order · Double-tap: back'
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
    'Double-tap: back; on Home: exit',
    'Hold: speak; release: finish',
  ],
  [
    'Home: your apps, Needs you on top',
    'An app: New trade, holdings, History',
    'Review: swipe for size, Tap sends',
    'Proposal: Back skips it',
  ],
  [
    'Tap, then hold: the menu',
    'Menu: New trade, Pause, Practice',
    'Every event stays in Activity',
    'Connect apps on the website',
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
