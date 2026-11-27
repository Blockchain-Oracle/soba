import {
  APP,
  type Card,
  type CardAction,
  type CardLine,
  FRESHNESS,
  type Freshness,
  formatUsd,
  GLYPH,
  type GlassView,
  type LensIcon,
  type Mode,
} from '@soba/core'

/**
 * Turns cards and navigation state into the exact text the glasses show
 * (a GlassView). Pure functions: the plugin renders the result and reports it,
 * so the website mirror shows identical text.
 */

/** Optional pixel-accurate truncation (the plugin passes @evenrealities/pretext). */
export type FitFn = (text: string, slot: 'header' | 'body' | 'hint') => string

const identityFit: FitFn = (text) => text

/** Body lines visible at once; longer action lists scroll a window around the selection. */
export const VISIBLE_BODY_LINES = 4

export function modeLabel(mode: Mode | undefined, trying = false): string {
  // A visitor on Sōba's practice accounts: Try, always Practice.
  if (trying) return 'Try · Practice'
  if (mode === 'live') return 'Real'
  if (mode === 'test') return 'Practice'
  return ''
}

/**
 * Coarse ages so the header changes at most every few seconds: each change is
 * a Bluetooth write, so "3s, 4s, 5s…" would cost battery for no real information.
 */
export function formatAge(ms: number): string {
  if (ms < 5_000) return 'now'
  const s = Math.floor(ms / 1_000)
  if (s < 60) return `${Math.floor(s / 5) * 5}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  return `${Math.floor(m / 60)}h`
}

/** Streamed data goes stale after 15 s; a card can allow longer (polled wallet balances). */
export function freshnessOf(
  asOf: number | undefined,
  now: number,
  staleAfterMs: number = FRESHNESS.staleAfterMs,
): Freshness {
  if (asOf === undefined) return 'live'
  const age = now - asOf
  const offlineAfterMs = staleAfterMs * (FRESHNESS.offlineAfterMs / FRESHNESS.staleAfterMs)
  if (age >= offlineAfterMs) return 'offline'
  if (age >= staleAfterMs) return 'stale'
  return 'live'
}

/**
 * The G2 firmware font skips characters it lacks without a trace, so "Sōba"
 * would show as "Sba" and "Can’t" as "Cant". The font covers ASCII, Latin-1,
 * arrows, box drawing and a few shapes (refs display.md); everything else that
 * Sōba writes is spelled with those here, at the last step before the lens.
 */
const LENS_REPLACEMENTS: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u2026': '...',
  '\u2013': '-',
  '\u2014': '-',
  '\u2212': '-',
  '\u2248': '~',
  '\u2022': '·',
  '\u20AE': 'T',
  '\u00A0': ' ',
}

export function lensSafe(text: string): string {
  let out = ''
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    const swap = LENS_REPLACEMENTS[ch]
    if (swap !== undefined) out += swap
    // Latin Extended-A (ō, ā, ž…): drop the accent, keep the letter.
    else if (code >= 0x100 && code <= 0x17f) out += ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    else out += ch
  }
  return out
}

function headerLeft(card: Card, fit: FitFn): string {
  const mode = modeLabel(card.mode, card.trying)
  return fit([card.title, mode].filter(Boolean).join(` ${GLYPH.dot} `), 'header')
}

function headerRight(card: Card, now: number, connected: boolean): string {
  if (!connected) return 'OFFLINE'
  if (card.asOf === undefined) return ''
  const freshness = freshnessOf(card.asOf, now, card.staleAfterMs)
  const age = formatAge(Math.max(0, now - card.asOf))
  return freshness === 'live' ? age : `${freshness.toUpperCase()} ${age}`
}

function fitLines(lines: CardLine[], fit: FitFn): CardLine[] {
  return lines.slice(0, VISIBLE_BODY_LINES).map((line) => ({ ...line, text: fit(line.text, 'body') }))
}

/** Word-wraps text into lines that each fit the lens width (the plugin passes real font metrics). */
export type WrapFn = (text: string) => string[]

/** Without font metrics: a conservative character count per line. */
const LINE_CHARS = 40

export const charWrap: WrapFn = (text) => {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    // Counted as the lens spells it ("…" is three characters there).
    if (lensSafe(next).length > LINE_CHARS && line) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

export interface ViewContext {
  now: number
  /**
   * Gesture hints: `full` names every gesture ("tap: open · hold: speak"), for
   * the first sessions; `short` keeps only the essential (Lens 2.0). Default full.
   */
  tips?: 'full' | 'short'
  /**
   * Whoever draws this view can show images (the glasses, the website's lens):
   * Detail then puts the card's chart under its first two lines. Left out,
   * Detail keeps all four text lines.
   */
  pictures?: boolean
  /** Socket state: when false the header says OFFLINE instead of an age. */
  connected: boolean
  fit?: FitFn
  wrap?: WrapFn
}

/** What Tap does on a plain card, and the way back. */
function plainHint(card: Card, position?: string): string {
  if (card.actions.length > 1) return 'Tap: actions · Double-tap: back'
  if (card.actions.length === 1) return 'Tap: review · Double-tap: back'
  return position ? 'Swipe: next · Double-tap: back' : 'Double-tap: back'
}

/** A card as it appears while browsing the deck. `position` ("2/4") shows when the card has no age. */
export function cardView(card: Card, ctx: ViewContext, position?: string): GlassView {
  const fit = ctx.fit ?? identityFit
  const freshness = ctx.connected ? freshnessOf(card.asOf, ctx.now, card.staleAfterMs) : 'offline'
  const right = headerRight(card, ctx.now, ctx.connected)
  return {
    headerLeft: headerLeft(card, fit),
    headerRight: right || position || '',
    body: fitLines(card.body, fit),
    hint: fit(card.hint ?? plainHint(card, position), 'hint'),
    freshness,
  }
}

/** The holding's preset actions, one per line, the selected one with ▶. Tap opens a review, never sends. */
export function actionsView(card: Card, selected: number, ctx: ViewContext): GlassView {
  const fit = ctx.fit ?? identityFit
  const start = Math.max(
    0,
    Math.min(selected - (VISIBLE_BODY_LINES - 1), card.actions.length - VISIBLE_BODY_LINES),
  )
  const windowed = card.actions.slice(start, start + VISIBLE_BODY_LINES)
  return {
    headerLeft: fit(
      [card.subject ?? card.title, modeLabel(card.mode, card.trying)].filter(Boolean).join(` ${GLYPH.dot} `),
      'header',
    ),
    headerRight: ctx.connected ? `${selected + 1}/${card.actions.length}` : 'OFFLINE',
    body: windowed.map((action, i) => {
      const isSelected = start + i === selected
      return {
        text: fit(`${isSelected ? GLYPH.pointer : '  '} ${action.label}`, 'body'),
        tone: isSelected && !action.blocked ? 'bright' : 'dim',
      }
    }),
    hint: fit(card.actions[selected]?.blocked?.copy ?? 'Tap: review · Double-tap: back', 'hint'),
    freshness: ctx.connected ? 'live' : 'offline',
  }
}

/** "Review NEAR · TEST", "Sending NEAR · TEST", "Result NEAR · TEST": the action's own target first. */
function targetHeader(word: string, card: Card, fit: FitFn, action?: Pick<CardAction, 'target'>): string {
  return fit(headerText(word, card, action), 'header')
}

function headerText(word: string, card: Card, action?: Pick<CardAction, 'target'>): string {
  const mode = modeLabel(card.mode, card.trying)
  return [`${word} ${action?.target ?? card.target ?? card.title}`, mode]
    .filter(Boolean)
    .join(` ${GLYPH.dot} `)
}

/** The verbs whose tap changes a setting rather than sending an order. */
const SETTING_VERBS = new Set(['apply', 'resume', 'unlink', 'ignore', 'open demo'])

export interface ReviewState {
  /** The terms changed when Tap was pressed: nothing went out, and these are the new ones. */
  changed?: boolean
  /** A changed review that hasn't been on the lens long enough to be read: Tap does nothing yet. */
  settling?: boolean
  /** A spoken "yes": the share of the countdown left (1 → 0) and its seconds. It sends at 0. */
  yes?: { left: number; seconds: number }
}

/**
 * The read-back before anything is sent. It names the target, the account and
 * the network, says "Not sent" until the tap, and the hint names exactly what
 * the tap does ("Tap: set stop"). Swipes change a preset value when there are
 * several, and line 4 says which unit.
 */
export function confirmView(
  card: Card,
  action: Pick<CardAction, 'label' | 'confirm' | 'verb' | 'target'>,
  ctx: ViewContext,
  /** Which of the action's preset values this is, and what a swipe changes. */
  size?: { index: number; count: number; unit?: string },
  state: ReviewState = {},
): GlassView {
  const fit = ctx.fit ?? identityFit
  // Terms that can't show whole are never approved on the lens (final spec, "Display and wording").
  if (!reviewFits(card, action, ctx)) {
    return {
      headerLeft: targetHeader('Review', card, fit, action),
      headerRight: 'Not sent',
      body: [
        { text: 'Review this trade on the website', tone: 'bright' },
        { text: 'Its terms are too long for the lens', tone: 'normal' },
        { text: 'Nothing was sent', tone: 'dim' },
      ],
      hint: fit('Double-tap: back', 'hint'),
      freshness: ctx.connected ? 'live' : 'offline',
    }
  }
  const swipes = size && size.count > 1 && size.unit ? `Swipe up/down: ${size.unit}` : ''
  const lines: CardLine[] = action.confirm.length
    ? [...action.confirm]
    : [{ text: action.label, tone: 'bright' }]
  // The unit line only takes a free fourth line: a required term (the account) is never replaced.
  const terms =
    swipes && lines.length < VISIBLE_BODY_LINES ? [...lines, { text: swipes, tone: 'dim' as const }] : lines
  // The banner takes a line only when one is free: a changed review never drops a term.
  // With four term lines, "Changed" in the header and the settling hint say it.
  const body =
    state.changed && terms.length < VISIBLE_BODY_LINES
      ? [{ text: 'Order changed · review again', tone: 'bright' as const }, ...terms]
      : terms
  const verb = action.verb ?? 'send'
  // "Tap: cancel order · Double-tap: cancel" would read twice: cancelling an order backs out instead.
  const back = verb.startsWith('cancel') ? 'Double-tap: back' : 'Double-tap: cancel'
  // Four term lines leave no room for the unit line: the hint says the swipe instead ("Swipe: size").
  const swipeHint =
    swipes && terms === lines
      ? `Swipe: ${size?.unit === 'amount' ? 'size' : size?.unit} · Tap: ${verb} · ${back}`
      : ''
  const tapHint = swipeHint && fit(swipeHint, 'hint') === swipeHint ? swipeHint : `Tap: ${verb} · ${back}`
  const left = card.expiresAt !== undefined ? Math.max(0, Math.ceil((card.expiresAt - ctx.now) / 1000)) : null
  return {
    headerLeft: targetHeader('Review', card, fit, action),
    headerRight: !ctx.connected
      ? 'OFFLINE'
      : state.changed
        ? 'Changed'
        : left !== null
          ? `Not sent · ${left}s`
          : 'Not sent',
    body: fitLines(body, fit),
    hint: fit(
      !ctx.connected
        ? 'Offline · Double-tap: cancel'
        : state.settling
          ? 'Read changes · Double-tap: cancel'
          : state.yes
            ? `${bar(state.yes.left, YES_BAR_CELLS)} Sends in ${state.yes.seconds}s ${GLYPH.dot} Double-tap: stop`
            : tapHint,
      'hint',
    ),
    freshness: ctx.connected ? 'live' : 'offline',
  }
}

/**
 * Every term of a review fits its line whole (characters and measured
 * pixels), and its header keeps the network. False means the lens must not
 * offer Send: the website reviews it.
 */
export function reviewFits(
  card: Card,
  action: Pick<CardAction, 'label' | 'confirm' | 'target'>,
  ctx: Pick<ViewContext, 'fit'>,
): boolean {
  const fit = ctx.fit
  const whole = (text: string, slot: 'header' | 'body') =>
    lensSafe(text).length <= (slot === 'header' ? 32 : 40) && (!fit || fit(text, slot) === lensSafe(text))
  const lines = action.confirm.length ? action.confirm : [{ text: action.label }]
  const header = headerText('Review', card, action)
  return (
    lines.length <= VISIBLE_BODY_LINES && lines.every((l) => whole(l.text, 'body')) && whole(header, 'header')
  )
}

/** Shown the instant the user taps, before the network answers. Nothing can cancel it now. */
export function sendingView(
  card: Card,
  action: Pick<CardAction, 'label' | 'summary' | 'verb' | 'target'>,
  ctx: ViewContext,
): GlassView {
  const fit = ctx.fit ?? identityFit
  const setting = SETTING_VERBS.has(action.verb ?? 'send')
  return {
    headerLeft: targetHeader('Sending', card, fit, action),
    headerRight: '',
    body: [
      { text: setting ? 'Applying change...' : 'Sending order...', tone: 'bright' },
      { text: fit(action.summary ?? action.label, 'body'), tone: 'normal' },
      { text: fit(card.account ?? '', 'body'), tone: 'dim' },
      { text: 'Wait for the result', tone: 'dim' },
    ],
    hint: fit('Sending · wait for result', 'hint'),
    freshness: 'live',
  }
}

/** The Result: it stays until the wearer leaves. Its status word sits right of the header. */
/** A Result's mark beside its first lines: sent, waiting (or still being checked), not sent. */
export function resultIcon(status: string | undefined): LensIcon | undefined {
  if (status === 'Done' || status === 'Partly done') return 'check'
  if (status === 'Waiting' || status === 'Accepted' || status === 'Unknown') return 'clock'
  if (status === 'Not sent' || status === 'Rejected') return 'cross'
  return undefined
}

export function resultView(card: Card, ctx: ViewContext): GlassView {
  const fit = ctx.fit ?? identityFit
  const icon = ctx.pictures ? resultIcon(card.status) : undefined
  return {
    headerLeft: headerLeft(card, fit),
    headerRight: card.status ?? '',
    body: fitLines(card.body, fit),
    hint: fit(card.record ? 'Tap: activity · Double-tap: back' : 'Double-tap: back', 'hint'),
    freshness: 'live',
    ...(icon ? { icon } : {}),
  }
}

export interface VoiceViewState {
  phase: 'listening' | 'thinking'
  /** The words heard so far. */
  text: string
  /** Held the temple (release finishes) or picked "Ask Soba" from the menu (tap finishes). */
  how: 'hold' | 'tap'
}

/**
 * A spoken command in progress: the words appear as they are heard, so the
 * wearer can see Sōba understood before letting go. The newest words win when
 * they don't all fit.
 */
export function voiceView(state: VoiceViewState, ctx: ViewContext): GlassView {
  const fit = ctx.fit ?? identityFit
  const wrap = ctx.wrap ?? charWrap
  const heard = state.text.trim()
  const caption = heard ? wrap(`"${heard}"`).slice(-(VISIBLE_BODY_LINES - 1)) : []
  const listening = state.phase === 'listening'
  const body: CardLine[] = [
    { text: listening ? 'Listening...' : 'Working it out...', tone: 'bright' },
    ...(caption.length
      ? caption.map((text): CardLine => ({ text, tone: listening ? 'normal' : 'dim' }))
      : listening
        ? [
            { text: 'Ask, act or set an alert', tone: 'dim' as const },
            { text: '"close half my ETH"', tone: 'dim' as const },
          ]
        : []),
  ]
  const finish = state.how === 'hold' ? 'Release: finish' : 'Tap: finish'
  return {
    headerLeft: fit(`Ask ${APP.name}`, 'header'),
    headerRight: listening ? 'listening' : '',
    body: fitLines(body, fit),
    hint: fit(
      listening ? `${finish} ${GLYPH.dot} Double-tap: cancel` : 'Working · Double-tap: cancel',
      'hint',
    ),
    freshness: 'live',
  }
}

/** The spoken-yes countdown's bar on the hint line: 8 cells + "Sends in 5s · Double-tap: stop" fit 40. */
const YES_BAR_CELLS = 8

/** A bar like ━━━━━━──── for "how far from liquidation" style ratios (0–1). */
export function bar(ratio: number, cells = 10): string {
  const clamped = Math.min(1, Math.max(0, ratio))
  const full = Math.round(clamped * cells)
  return GLYPH.barFull.repeat(full) + GLYPH.barEmpty.repeat(cells - full)
}

/** Signed percent with an arrow, number first: "▲2.1%" / "▼0.8%". */
export function signedPct(value: number, digits = 1): string {
  const arrow = value >= 0 ? GLYPH.up : GLYPH.down
  return `${arrow}${Math.abs(value).toFixed(digits)}%`
}

/**
 * A market price the way Hyperliquid quotes it: up to five significant
 * figures, never fewer than the whole number, at most six decimals, no
 * padding zeros: 58,498 · 1,646.1 · 67.233 · 2.78 · 0.002375. An averaged
 * fill (58,498.0995…) reads the same way.
 */
export function formatMarketPrice(value: number): string {
  const whole = Math.floor(Math.log10(Math.abs(value) || 1)) + 1
  const decimals = Math.min(6, Math.max(0, 5 - whole))
  return value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: decimals })
}

/**
 * An executed quantity exactly as the venue reported it: 105.5 · 0.000001 ·
 * 1,234.5678. Never rounded to a whole number or to zero (a fill is a fact,
 * not a display preset).
 */
export function exactQty(value: number): string {
  return Number(value.toPrecision(10)).toLocaleString('en-US', { maximumFractionDigits: 8 })
}

/** Two venue quantities are the same size: exact decimals, only floating-point noise apart. */
export function sameQty(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
}

/**
 * The first wording that fits a lens line (40 characters as the lens spells
 * them), shortest last; the last one is cut with "..." only if none fit.
 */
export function fitFirst(candidates: string[], max = 40): string {
  for (const text of candidates) if (lensSafe(text).length <= max) return text
  const last = lensSafe(candidates[candidates.length - 1] ?? '')
  return `${last.slice(0, max - 3).trimEnd()}...`
}

/** A price with sensible precision: 96,410 · 3,061.5 · 182.4 · 0.4123. */
/**
 * Lens 3.0's large type (the read-back's before → after, Detail's size): a
 * quantity short enough to read at a glance. The terms beside it keep every
 * digit that is sent. Coins sized in the millions compact (1.25M, 3.40B).
 */
export function glanceQty(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (abs >= 1_000) return Math.round(n).toLocaleString('en-US')
  if (abs >= 1) return Number(n.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 })
  return abs === 0 ? '0' : String(Number(n.toPrecision(3)))
}

export function formatUsdPrice(value: number): string {
  const abs = Math.abs(value)
  const digits = abs >= 1_000 ? 0 : abs >= 100 ? 1 : abs >= 1 ? 2 : 4
  return value.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
}

/** A quantity without trailing zeros: 0.05 · 1.2 · 300. */
export function formatQty(value: number): string {
  const abs = Math.abs(value)
  const digits = abs >= 100 ? 0 : abs >= 1 ? 3 : 5
  return Number(value.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits })
}

/** Unsigned money, compact: "$12,345" / "$3.10" (core's, so readiness and the lens say the same). */
export { formatUsd }

/** Signed money, compact: "+$142" / "-$3.10". */
export function signedUsd(value: number): string {
  const sign = value >= 0 ? '+' : '-'
  const abs = Math.abs(value)
  const digits = abs >= 100 ? 0 : 2
  return `${sign}$${abs.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`
}

/** Big money, short: "$1.07B" · "$46.2M" · "$139K" · "$820". Unsigned. */
export function compactUsd(value: number): string {
  const abs = Math.abs(value)
  const units: [number, string][] = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ]
  for (const [size, unit] of units) {
    if (abs >= size) {
      const n = abs / size
      return `$${Number(n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2))}${unit}`
    }
  }
  return `$${Math.round(abs)}`
}

/** A prediction-market price (0–1) as cents: 0.62 → "62¢", 0.035 → "3.5¢". */
export function formatCents(price: number): string {
  const cents = price * 100
  if (cents > 0 && cents < 0.1) return '<0.1¢'
  return `${cents < 10 ? Number(cents.toFixed(1)) : Math.round(cents)}¢`
}

/** A change in a prediction-market price, signed: +0.04 → "▲4¢". */
export function signedCents(delta: number): string {
  const cents = Math.abs(delta * 100)
  const shown = cents < 10 ? Number(cents.toFixed(1)) : Math.round(cents)
  if (shown === 0) return '0¢'
  return `${delta > 0 ? GLYPH.up : GLYPH.down}${shown}¢`
}
