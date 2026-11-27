import {
  type Card,
  type CardActionVariant,
  type CardEntry,
  type GlassView,
  type LensActivity,
  type LensLayout,
  type LensRow,
  RISK,
  type ShortcutSummary,
  VENUES,
  type VenueId,
} from '@soba/core'
import { alertChoices, homeEntries, isProposal, pageOf, secondsLeft, signedCompactUsd } from './screens'

/**
 * Lens 3.0's wiring (plan R7; context/product-fidelity/48-lens-3.md): each
 * screen's template, built from what that screen already shows. The words
 * stay exactly as today's screens write them (they are the text twin); these
 * functions only add the numbers the pictures draw. Anything a template needs
 * and the data lacks returns undefined, and the screen stays classic.
 */

type Layout<K extends LensLayout['kind']> = Extract<LensLayout, { kind: K }>

const SEP = ' · '
/** Every layout string within its schema limit, cut visibly (a view that fails the schema freezes the mirror). */
const cap = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 3)}...`)
/** "ETH short 25x · 4.8% from liq" → ["ETH short 25x", "4.8% from liq"]. */
const split = (text: string): [string, string] => {
  const at = text.indexOf(SEP)
  return at < 0 ? [text.trim(), ''] : [text.slice(0, at).trim(), text.slice(at + SEP.length).trim()]
}

const VENUE_BY_NAME = new Map<string, VenueId>(
  Object.entries(VENUES).map(([id, v]) => [v.name.toLowerCase(), id as VenueId]),
)
/** An app card's venue: its own field, or its title ("Hyperliquid", "Trust Wallet"). */
export function venueOf(card: Card | undefined): VenueId | undefined {
  if (!card) return undefined
  return card.venue ?? VENUE_BY_NAME.get(card.title.toLowerCase().replace(/ · .*$/, ''))
}

/** A bar's fill for a position: fuller the closer it is to liquidation (empty at 50% away). */
const liqFill = (pct: number) => Math.max(0.04, Math.min(1, 1 - pct / 50))
const liqText = (pct: number) => `${pct.toFixed(pct < 10 ? 1 : 0)}%`
const cents = (p: number) => `${Math.round(p * 100)}c`
const signedCents = (m: number) => `${m >= 0 ? '+' : '-'}${Math.abs(Math.round(m * 100))}c`

// ── Home ────────────────────────────────────────────────────────────────────

export function homeLayout(deck: Card[], selected: number): Layout<'home'> | undefined {
  const session = deck.find((c) => c.kind === 'session')
  const today = session?.todayUsd
  // The day's change when it's known; otherwise the total, which every session has.
  if (typeof today !== 'number' && !session?.stat) return undefined
  const entries = homeEntries(deck)
  const { start } = pageOf(selected, entries.length)
  const apps = deck.filter((c) => c.kind === 'app')
  const needs = deck.find((c) => c.kind === 'needs')?.entries?.length ?? 0
  const rows = entries.slice(start, start + 4).map((e): LensRow => {
    switch (e.k) {
      case 'app':
        return {
          text: cap(e.card.title, 64),
          value: cap(e.card.off ?? e.card.stat ?? '', 24),
          venue: venueOf(e.card),
          tone: e.card.off ? 'dim' : e.card.row?.needs ? 'bright' : 'normal',
        }
      case 'entry': {
        const [text, value] = split(e.entry.text)
        return { text: cap(text, 64), value: cap(value, 24), tone: e.entry.needs ? 'bright' : 'normal' }
      }
      case 'needs':
        return { text: 'Needs you', value: needs ? String(needs) : '', tone: 'bright' }
      case 'resume':
        return { text: 'Alerts paused', value: 'resume', tone: 'bright' }
      case 'watchlist':
        return { text: 'Watchlist', tone: 'normal' }
      case 'activity':
        return { text: 'Activity', tone: 'normal' }
      case 'more':
        return { text: 'More', tone: 'dim' }
    }
    // Every kind of entry is handled above; a new kind reads as plain words until it gets its own row.
    return { text: '', tone: 'dim' }
  })
  const only = apps.length === 1 ? apps[0] : undefined
  const where = only ? only.title : `${apps.length} apps`
  return {
    kind: 'home',
    big: cap(
      typeof today === 'number' ? signedCompactUsd(today).replace('−', '-') : (session?.stat ?? ''),
      10,
    ),
    caption: cap(typeof today === 'number' ? `today · ${where}` : `total · ${where}`, 32),
    sub: needs ? `${needs} need${needs === 1 ? 's' : ''} you` : 'nothing urgent',
    rows,
    selected: selected - start,
  }
}

// ── Lists: an app's home, Needs you ─────────────────────────────────────────

/**
 * An app's rows or Needs you: bars when its holdings are positions, meters when
 * they're bets. Rows that aren't holdings (Add money, New trade) keep their words.
 */
export function listLayout(
  entries: CardEntry[],
  selected: number,
  cardOf: (id: string) => Card | undefined,
): { layout: Layout<'bars'> | Layout<'odds'> } | undefined {
  const gauges = entries.map((e) => (e.go?.to === 'card' ? cardOf(e.go.id)?.row?.gauge : undefined))
  if (gauges.some((g) => g?.kind === 'odds') && gauges.every((g) => !g || g.kind === 'odds')) {
    // Bets take two lines each: three to a page, and the page count says so.
    const start = Math.floor(Math.max(0, selected) / 3) * 3
    const rows = entries.slice(start, start + 3).map((e, i): LensRow => {
      const g = gauges[start + i]
      if (g?.kind !== 'odds') return { text: cap(e.text, 64), tone: e.needs ? 'bright' : 'normal' }
      const [question] = split(e.text)
      return {
        text: cap(question, 64),
        value: `${g.outcome} ${cents(g.price)}`,
        ...(g.move !== undefined && Math.abs(g.move) >= 0.005 ? { tag: signedCents(g.move) } : {}),
        fill: g.price,
        tone: e.needs ? 'bright' : 'normal',
      }
    })
    const end = Math.min(entries.length, start + 3)
    return {
      layout: {
        kind: 'odds',
        rows,
        selected: selected - start,
        ...(entries.length > 3 ? { page: `${start + 1}-${end}/${entries.length}` } : {}),
      },
    }
  }
  if (!gauges.some((g) => g?.kind === 'liq')) return undefined
  const { start } = pageOf(selected, entries.length)
  const rows = entries.slice(start, start + 4).map((e, i): LensRow => {
    const g = gauges[start + i]
    const [name, rest] = split(e.text)
    if (g?.kind !== 'liq')
      return { text: cap(name, 64), value: cap(rest, 24), tone: e.needs ? 'bright' : 'normal' }
    return {
      text: cap(name, 64),
      value: liqText(g.pct),
      ...(g.stop ? {} : { tag: 'no stop' }),
      fill: liqFill(g.pct),
      tone: e.needs ? 'bright' : 'normal',
    }
  })
  return { layout: { kind: 'bars', rows, selected: selected - start } }
}

// ── Detail ──────────────────────────────────────────────────────────────────

/** A position inside the warning distance gets the ring; everything with numbers gets chart and table. */
export function detailLayout(card: Card): Layout<'ring'> | Layout<'detail'> | undefined {
  const g = card.row?.gauge
  if (g?.kind === 'liq' && g.pct < RISK.warnLiqDistancePct && card.facts?.length) {
    return {
      kind: 'ring',
      pct: g.pct,
      scale: RISK.warnLiqDistancePct,
      caption: 'to liquidation',
      facts: card.facts.slice(0, 4),
    }
  }
  if (card.facts?.length) return { kind: 'detail', facts: card.facts.slice(0, 4) }
  return undefined
}

// ── The read-back ───────────────────────────────────────────────────────────

export function reviewLayout(
  action: Pick<CardActionVariant, 'review' | 'tag'>,
  sizes: { options: Pick<CardActionVariant, 'tag'>[]; index: number } | null,
): Layout<'review'> | Layout<'ladder'> | undefined {
  // A stop or target: the ladder beside its terms (the template drops it if a term won't fit).
  const levels = action.review?.levels
  const mark = action.review?.mark
  if (levels?.length && mark !== undefined) {
    return {
      kind: 'ladder',
      levels: levels.map((l) => ({ label: l.label, price: l.price, tone: l.key ? 'bright' : 'normal' })),
      mark,
    }
  }
  const tags = sizes && sizes.options.length > 1 ? sizes.options.map((o) => o.tag) : []
  const sizeRow =
    tags.length && tags.every((t): t is string => Boolean(t))
      ? { options: tags.slice(0, 4).map((t) => t.slice(0, 8)), selected: sizes?.index ?? 0 }
      : undefined
  const change = action.review?.rows[0]
  const price = action.review?.price
  if (!sizeRow && !change && !price) return undefined
  return {
    kind: 'review',
    ...(sizeRow ? { sizes: sizeRow } : {}),
    ...(change ? { change } : {}),
    ...(price ? { price } : {}),
  }
}

/**
 * A wallet swap's read-back (d13): what goes and about what comes back, large;
 * the wallet and network, then its approvals, under them. Built from the
 * read-back's own lines ("Swap $10 USDC to ETH", "About 0.0031 ETH"); anything
 * else stays the classic page.
 */
export function swapLayout(
  card: Card,
  action: Pick<CardActionVariant, 'confirm'>,
): Layout<'swap'> | undefined {
  if (!card.venue || VENUES[card.venue]?.kind !== 'wallet') return undefined
  const [what, back, where, approve] = (action.confirm ?? []).map((l) => l.text)
  if (!what?.startsWith('Swap ') || !back?.startsWith('About ')) return undefined
  const give = what.split(' to ')[0] ?? ''
  const get = `-> ~${back.slice('About '.length)}`
  if (!give || give.length > 20 || get.length > 20) return undefined
  return {
    kind: 'swap',
    venue: card.venue,
    big: [give, get],
    lines: [where, approve].filter((l): l is string => Boolean(l)).map((l) => cap(l, 60)),
  }
}

// ── Frames and notices ──────────────────────────────────────────────────────

/** A shortcut's proposal counts down; a risk notice is the danger card; others stay classic. */
export function frameLayout(card: Card, selected: number, now: number): Layout<'frame'> | undefined {
  const lines = card.body.slice(0, 2).map((l) => cap(l.text, 60))
  if (isProposal(card) && card.expiresAt !== undefined) {
    const left = secondsLeft(card.expiresAt, now)
    const total = card.asOf
      ? Math.max(left, Math.round((card.expiresAt - card.asOf) / 1000))
      : Math.max(left, 30)
    return {
      kind: 'frame',
      style: 'countdown',
      pills: [],
      title: card.title.slice(0, 20),
      lines,
      choices: alertChoices(card),
      selected,
      left,
      total,
    }
  }
  // A Telegram call that can be copied (d21): its headline large, Skip first, then Review.
  if (card.kind === 'call' && alertChoices(card)[0] === 'Skip this call') {
    const [headline] = split(card.body[0]?.text ?? '')
    if (headline)
      return {
        kind: 'frame',
        style: 'call',
        pills: [],
        title: headline.slice(0, 20),
        lines: card.body.slice(0, 2).map((l) => cap(l.text, 60)),
        choices: alertChoices(card),
        selected,
      }
  }
  if (card.icon === 'warning') {
    const [what] = split(card.body[0]?.text ?? card.title)
    return {
      kind: 'frame',
      style: 'danger',
      icon: 'warning',
      pills: [card.title.toUpperCase().slice(0, 16)],
      title: what.slice(0, 20),
      lines: [card.body[0]?.text ?? '', card.body[1]?.text ?? ''].filter(Boolean).map((l) => cap(l, 60)),
      choices: alertChoices(card),
      selected,
    }
  }
  return undefined
}

/** A Telegram call as a notice: its headline large, its terms under it; Tap opens the copies. */
export function callLayout(card: Card): Layout<'frame'> | undefined {
  if (card.kind !== 'call') return undefined
  const [headline] = split(card.body[0]?.text ?? '')
  if (!headline) return undefined
  return {
    kind: 'frame',
    style: 'call',
    pills: [],
    title: headline.slice(0, 20),
    lines: card.body.slice(0, 3).map((l) => cap(l.text, 60)),
    choices: [],
    selected: -1,
  }
}

// ── Voice and While away ────────────────────────────────────────────────────

export function voiceLayout(phase: string, text: string): Layout<'voice'> {
  const listening = phase === 'listening'
  return {
    kind: 'voice',
    said: text.trim().slice(0, 140),
    listening,
    lines: listening ? (text.trim() ? [] : ['Ask, act or set an alert']) : ['Working it out...'],
  }
}

const hhmm = (at: number) => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Session 2h 41m": how long the glasses have been on, to the minute (the page never ticks by the second). */
export function sessionLine(from: number | undefined, now: number): string | undefined {
  if (from === undefined || now - from < 60_000) return undefined
  const minutes = Math.floor((now - from) / 60_000)
  const h = Math.floor(minutes / 60)
  return `Session ${h ? `${h}h ${minutes % 60}m` : `${minutes}m`}`
}

export function awayLayout(items: LensActivity[], now: number, sessionFrom?: number): Layout<'away'> {
  const d = new Date(now)
  const alerts = items.filter((i) => i.kind === 'alert').length
  const session = sessionLine(sessionFrom, now)
  return {
    ...(session ? { session } : {}),
    kind: 'away',
    clock: hhmm(now),
    date: `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`,
    notes: [
      `${items.length} new since you looked`,
      alerts ? `${alerts} alert${alerts === 1 ? '' : 's'}` : '',
    ].filter(Boolean),
    items: items.slice(0, 4).map((i) => ({ time: hhmm(i.at), text: cap(i.row, 40) })),
    selected: -1,
  }
}

// ── More: the Watchlist, New trade, Shortcuts, How to use, the link code ──

/** A coin's watch row: "BTC · $63,050 · +2.1%" (the API's own words). */
const isCoin = (e: CardEntry) => e.id.startsWith('watch:coin:')
/** "+2.1%" → "▲2.1%", "-0.4%" → "▼0.4%". */
const moved = (move: string) => `${/^[-−]/.test(move) ? '▼' : '▲'}${move.replace(/^[+−-]/, '')}`

/**
 * The Watchlist (d19): each coin as symbol, price and the day's move; bets and
 * market cards keep their words. The line on top runs through every coin's
 * move, the page count first when there is more than one page.
 */
export function pulseLayout(entries: CardEntry[], selected: number): Layout<'pulse'> | undefined {
  if (!entries.some(isCoin)) return undefined
  const { start, label } = pageOf(selected, entries.length)
  const rows = entries.slice(start, start + 4).map((e): LensRow => {
    if (!isCoin(e)) return { text: cap(e.text, 64), tone: e.needs ? 'bright' : 'normal' }
    const [symbol = '', price = '', move = ''] = e.text.split(SEP)
    return {
      text: cap(symbol, 64),
      value: cap(price, 24),
      ...(move ? { tag: cap(move, 14) } : {}),
      tone: 'normal',
    }
  })
  const moves = entries.filter(isCoin).map((e) => {
    const [symbol = '', , move] = e.text.split(SEP)
    return move ? `${symbol} ${moved(move)}` : symbol
  })
  return {
    kind: 'pulse',
    ticker: cap([label, ...moves].filter(Boolean).join('   '), 64),
    rows,
    selected: selected - start,
  }
}

/** An app on the strip: switched off, needs you, or fine. */
const appState = (card: Card): 'off' | 'act' | 'ok' | 'wait' =>
  card.off ? 'off' : card.row?.needs ? 'act' : card.kind === 'app' && card.asOf === undefined ? 'wait' : 'ok'

/**
 * New trade's apps as the strip (d3): every app's mark with its state, the
 * caret on the one in front, and under it its money and what's in it.
 */
export function stripLayout(apps: Card[], selected: number): Layout<'strip'> | undefined {
  const marks = apps.map((a) => ({ venue: venueOf(a), state: appState(a) }))
  const app = apps[selected]
  if (!app || marks.length > 8 || marks.some((m) => !m.venue)) return undefined
  const more = (app.row?.text ?? '')
    .split(SEP)
    .filter((part) => part !== app.title && !part.startsWith('$'))
    .join(SEP)
  return {
    kind: 'strip',
    apps: marks.map((m) => ({ venue: m.venue as VenueId, state: m.state })),
    selected,
    lines: [[app.title, app.stat].filter(Boolean).join(SEP), app.off ?? more]
      .filter(Boolean)
      .map((l) => cap(l, 60)),
  }
}

/** "14:05", in the glasses' own clock. */
const hm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** More ▸ Today (d4): the day's P/L as it went, with the times under it. Undefined until there's a day. */
export function arcLayout(session: Card | undefined): Layout<'arc'> | undefined {
  const day = session?.day
  if (!day || day.points.length < 2) return undefined
  return {
    kind: 'arc',
    points: day.points,
    marks: [],
    ticks: [hm(day.from), hm((day.from + day.to) / 2), hm(day.to)],
  }
}

/** More ▸ Accounts (d17): an app's money and what's open in it, as two bracketed panels. */
export function panelsLayout(app: Card | undefined): Layout<'panels'> | undefined {
  const f = app?.facts
  if (!f || f.length < 4) return undefined
  const [total, ready, open, risk] = f as [
    [string, string],
    [string, string],
    [string, string],
    [string, string],
  ]
  return {
    kind: 'panels',
    panels: [
      { title: 'Money', rows: [total, ready] },
      { title: 'Positions', rows: [open, risk] },
    ],
  }
}

/** Shortcuts on one page of the lens: each takes its name and up to two lines of rule. */
const SHORTCUTS_PER_PAGE = 2

/**
 * Shortcuts (d22): each one ticked or not, its whole rule under it, two to a
 * page. The lens shows them; they're switched on the phone page or the website.
 */
export function checklistLayout(items: ShortcutSummary[], selected: number): Layout<'checklist'> | undefined {
  if (!items.length) return undefined
  const start = Math.floor(Math.max(0, selected) / SHORTCUTS_PER_PAGE) * SHORTCUTS_PER_PAGE
  const end = Math.min(items.length, start + SHORTCUTS_PER_PAGE)
  return {
    kind: 'checklist',
    rows: items.slice(start, end).map((s) => ({
      name: cap(s.name, 24),
      rule: cap(s.sentence, 160),
      state: s.on ? 'on' : 'off',
      on: s.on,
    })),
    selected: selected - start,
    ...(items.length > SHORTCUTS_PER_PAGE ? { page: `${start + 1}-${end}/${items.length}` } : {}),
  }
}

/** The gestures the legend knows, with their marks (the same ones every hint uses). */
const GESTURE_MARKS: Record<string, string> = {
  'Swipe up/down': '▲▼',
  Tap: '▶',
  'Double-tap': '×',
  Hold: '●',
  'Tap, then hold': '≡',
}

/**
 * How to use (d18): a help page that is all gestures becomes the legend box,
 * gesture, mark and what it does, in the page's own words. Other pages stay text.
 */
export function legendLayout(lines: string[]): Layout<'legend'> | undefined {
  const rows = lines.map((line) => {
    const at = line.indexOf(': ')
    const gesture = at < 0 ? '' : line.slice(0, at)
    const mark = GESTURE_MARKS[gesture]
    return mark ? { gesture, mark, action: cap(line.slice(at + 2), 24) } : null
  })
  if (!rows.length || rows.length > 4 || rows.some((r) => !r)) return undefined
  return {
    kind: 'legend',
    lines: ['Every screen ends with what Tap does'],
    rows: rows.filter((r): r is NonNullable<typeof r> => r !== null),
  }
}

/** "Link · usesoba.xyz/link · ABCD 1234": where to type it, and the code. */
const LINK_LINE = /^Link · (\S+) · ([A-Z0-9]{2,6}(?: [A-Z0-9]{2,6})?)$/

/**
 * Before linking (d16): the code large in its box, where to type it under it,
 * then the other way in (Try) and when the code renews. Until the code
 * arrives the card stays as words ("getting your code...").
 */
export function codeLayout(card: Card): Layout<'code'> | undefined {
  if (card.kind !== 'setup') return undefined
  const found = LINK_LINE.exec(card.body[0]?.text ?? '')
  if (!found?.[1] || !found[2]) return undefined
  const foot = card.body[2]?.text
  return {
    kind: 'code',
    code: found[2],
    url: cap(found[1], 32),
    note: cap(card.body[1]?.text ?? '', 40),
    ...(foot ? { foot: cap(foot, 40) } : {}),
  }
}

/** Attaches a layout to a view; its text twin (header, body, page count) stays as written. */
export function withLayout(view: GlassView, found: { layout: LensLayout } | undefined): GlassView {
  return found ? { ...view, layout: found.layout } : view
}
