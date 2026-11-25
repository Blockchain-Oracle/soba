import {
  APP,
  type Card,
  type CardAction,
  type CardLine,
  FRESHNESS,
  type Freshness,
  GLYPH,
  type GlassView,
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

export function modeLabel(mode: Mode | undefined): string {
  if (mode === 'live') return 'LIVE'
  if (mode === 'test') return 'TEST'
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

function headerLeft(card: Card, fit: FitFn): string {
  const mode = modeLabel(card.mode)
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
    if (next.length > LINE_CHARS && line) {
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
  /** Socket state: when false the header says OFFLINE instead of an age. */
  connected: boolean
  fit?: FitFn
  wrap?: WrapFn
}

/** A card as it appears while browsing the deck. `position` is e.g. "2/4". */
export function cardView(card: Card, ctx: ViewContext, position?: string): GlassView {
  const fit = ctx.fit ?? identityFit
  const freshness = ctx.connected ? freshnessOf(card.asOf, ctx.now, card.staleAfterMs) : 'offline'
  const parts = [position, card.hint].filter(Boolean)
  if (!card.hint && card.actions.length > 0) parts.push('tap for actions')
  else if (!card.hint && position) parts.push('swipe for more')
  return {
    headerLeft: headerLeft(card, fit),
    headerRight: headerRight(card, ctx.now, ctx.connected),
    body: fitLines(card.body, fit),
    hint: fit(parts.join(` ${GLYPH.dot} `), 'hint'),
    freshness,
  }
}

/** The card's preset actions with a ▶ on the selected one. */
export function actionsView(card: Card, selected: number, ctx: ViewContext): GlassView {
  const fit = ctx.fit ?? identityFit
  const start = Math.max(
    0,
    Math.min(selected - (VISIBLE_BODY_LINES - 1), card.actions.length - VISIBLE_BODY_LINES),
  )
  const windowed = card.actions.slice(start, start + VISIBLE_BODY_LINES)
  return {
    headerLeft: headerLeft(card, fit),
    headerRight: `${selected + 1}/${card.actions.length}`,
    body: windowed.map((action, i) => {
      const isSelected = start + i === selected
      return {
        text: fit(`${isSelected ? GLYPH.pointer : '  '} ${action.label}`, 'body'),
        tone: isSelected ? 'bright' : 'dim',
      }
    }),
    hint: fit('tap to pick · double-tap back', 'hint'),
    freshness: 'live',
  }
}

/** Read-back before anything is sent. Nothing happens until the tap. */
export function confirmView(card: Card, action: CardAction, ctx: ViewContext): GlassView {
  const fit = ctx.fit ?? identityFit
  return {
    headerLeft: headerLeft(card, fit),
    headerRight: 'confirm',
    body: fitLines(action.confirm.length ? action.confirm : [{ text: action.label, tone: 'bright' }], fit),
    hint: fit('tap to confirm · double-tap cancel', 'hint'),
    freshness: 'live',
  }
}

/** Shown the instant the user taps, before the network answers. */
export function sendingView(card: Card, action: CardAction, ctx: ViewContext): GlassView {
  const fit = ctx.fit ?? identityFit
  return {
    headerLeft: headerLeft(card, fit),
    headerRight: '',
    body: [
      { text: 'Sending…', tone: 'bright' },
      { text: fit(action.label, 'body'), tone: 'dim' },
    ],
    hint: '',
    freshness: 'live',
  }
}

export interface VoiceViewState {
  phase: 'listening' | 'thinking'
  /** The words heard so far. */
  text: string
  /** Held the temple (release sends) or picked "Speak a command" from the menu (tap sends). */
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
    { text: listening ? 'Listening…' : 'Working it out…', tone: 'bright' },
    ...(caption.length
      ? caption.map((text): CardLine => ({ text, tone: listening ? 'normal' : 'dim' }))
      : listening
        ? [
            { text: 'Ask, act or set an alert', tone: 'dim' as const },
            { text: '"close half my ETH"', tone: 'dim' as const },
          ]
        : []),
  ]
  const send = state.how === 'hold' ? 'release to send' : 'tap to send'
  return {
    headerLeft: fit(`${APP.name} ${GLYPH.dot} voice`, 'header'),
    headerRight: listening ? 'listening' : '',
    body: fitLines(body, fit),
    hint: fit(listening ? `${send} ${GLYPH.dot} double-tap cancel` : 'double-tap cancel', 'hint'),
    freshness: 'live',
  }
}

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

/** A price with sensible precision: 96,410 · 3,061.5 · 182.4 · 0.4123. */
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

/** Unsigned money, compact: "$12,345" / "$3.10". */
export function formatUsd(value: number): string {
  const abs = Math.abs(value)
  const digits = abs >= 100 ? 0 : 2
  return `$${abs.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`
}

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
