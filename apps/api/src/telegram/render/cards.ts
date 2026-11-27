import { BRAND, qrSvg } from '@soba/brand'
import { formatUsd, type Mode, VENUES, type VenueId } from '@soba/core'
import { appLogo, box, coinLogo, DOWN, disc, type El, FAINT, INK, img, MUTED, spark, stage, UP } from './draw'

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${formatUsd(Math.abs(n))}`
const pct = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}%`

/** What the home and the day pictures show. */
export interface DayData {
  mode: Mode
  worthUsd: number | null
  todayUsd: number | null
  todayPct: number | null
  /** The day's values, oldest first, for the line. */
  day: (number | null)[]
  open: number
  callsWaiting: number
  glassesOn: boolean
  apps: { venue: VenueId; valueUsd: number | null }[]
}

function worthBlock(d: DayData, label: string): El {
  const up = (d.todayUsd ?? 0) >= 0
  return box(
    { alignItems: 'flex-end', justifyContent: 'space-between', gap: 40 },
    box(
      { flexDirection: 'column', gap: 6 },
      box({ fontSize: 26, color: MUTED }, label),
      box(
        { fontSize: 112, letterSpacing: -4, lineHeight: 1 },
        d.worthUsd === null ? '—' : formatUsd(d.worthUsd),
      ),
      d.todayUsd !== null
        ? box(
            { fontSize: 34, color: up ? UP : DOWN, marginTop: 8 },
            `${signed(d.todayUsd)}${d.todayPct !== null ? ` · ${pct(d.todayPct)}` : ''} today`,
          )
        : box({ fontSize: 30, color: FAINT, marginTop: 8 }, 'The day’s change shows after a day of history'),
    ),
    spark(d.day, 420, 150, up),
  )
}

function appRow(apps: DayData['apps']): El {
  return box(
    { gap: 28, alignItems: 'center' },
    ...apps
      .slice(0, 4)
      .map((a) =>
        box(
          { alignItems: 'center', gap: 12, fontSize: 26 },
          disc(appLogo(a.venue), 40),
          box(
            { flexDirection: 'column' },
            box({ fontSize: 20, color: FAINT }, VENUES[a.venue].name),
            a.valueUsd === null ? '—' : formatUsd(a.valueUsd),
          ),
        ),
      ),
  )
}

const glasses = (on: boolean) =>
  box(
    { alignItems: 'center', gap: 10, fontSize: 24, color: on ? BRAND.lens : FAINT },
    box({ width: 12, height: 12, borderRadius: 999, background: on ? BRAND.lens : FAINT }),
    on ? 'Glasses on' : 'Glasses off',
  )

/** Home: what everything is worth, today's change and its line, the apps, what's open, and the glasses. */
export function homeCard(d: DayData): El {
  const world = d.mode === 'test' ? 'Practice' : 'Real'
  return stage(
    { glow: (d.todayUsd ?? 0) >= 0 ? 'up' : 'down', right: [glasses(d.glassesOn)], mode: d.mode },
    d.apps.length === 0
      ? box(
          { flexDirection: 'column', gap: 14 },
          box({ fontSize: 26, color: MUTED }, 'Worth'),
          box({ fontSize: 64, letterSpacing: -2, lineHeight: 1.05 }, `Nothing connected in ${world} yet`),
          box({ fontSize: 30, color: MUTED }, 'Connect an app and your money, trades and calls show here.'),
        )
      : worthBlock(d, 'Worth'),
    box(
      { alignItems: 'flex-end', justifyContent: 'space-between' },
      appRow(d.apps),
      box(
        { flexDirection: 'column', alignItems: 'flex-end', fontSize: 26, color: MUTED, gap: 4 },
        d.apps.length ? `${d.open} open` : null,
        d.callsWaiting
          ? box({ color: INK }, `${d.callsWaiting} ${d.callsWaiting === 1 ? 'call' : 'calls'} waiting`)
          : null,
      ),
    ),
  )
}

/** Your day: the same numbers under a date, for the daily picture. */
export function dayCard(d: DayData, date: string): El {
  return stage(
    { glow: (d.todayUsd ?? 0) >= 0 ? 'up' : 'down', right: [date], mode: d.mode },
    worthBlock(d, 'Your day'),
    box(
      { alignItems: 'flex-end', justifyContent: 'space-between' },
      appRow(d.apps),
      box({ fontSize: 26, color: MUTED }, `${d.open} open`),
    ),
  )
}

/** What's open, across apps: up to six rows, biggest first. */
export interface OpenRow {
  symbol: string
  side: 'long' | 'short' | 'yes' | 'no'
  leverage: number | null
  venue: VenueId
  valueUsd: number
  pnlUsd: number
  pnlPct: number | null
}

export function openCard(rows: OpenRow[], mode: Mode): El {
  const shown = rows.slice(0, 6)
  return stage(
    { right: ['Open now'], mode },
    box(
      { flexDirection: 'column', gap: 14, marginTop: 16 },
      ...(shown.length
        ? shown.map((r) =>
            box(
              { alignItems: 'center', gap: 18, fontSize: 30 },
              disc(coinLogo(r.symbol), 44),
              box(
                { width: 330, gap: 10, alignItems: 'baseline' },
                r.symbol,
                box(
                  { color: r.side === 'long' || r.side === 'yes' ? UP : DOWN, fontSize: 26 },
                  r.side === 'long' ? 'Long' : r.side === 'short' ? 'Short' : r.side === 'yes' ? 'Yes' : 'No',
                ),
                r.leverage ? box({ color: MUTED, fontSize: 24 }, `${r.leverage}x`) : null,
              ),
              img(appLogo(r.venue), 30, { borderRadius: 8 }),
              box({ width: 220, justifyContent: 'flex-end', color: MUTED }, formatUsd(r.valueUsd)),
              box(
                { width: 300, justifyContent: 'flex-end', color: r.pnlUsd >= 0 ? UP : DOWN },
                `${signed(r.pnlUsd)}${r.pnlPct !== null ? ` · ${pct(r.pnlPct)}` : ''}`,
              ),
            ),
          )
        : [box({ fontSize: 40, color: MUTED }, 'Nothing open right now')]),
    ),
    rows.length > shown.length
      ? box({ fontSize: 24, color: FAINT }, `and ${rows.length - shown.length} more`)
      : box({}),
  )
}

/** Someone who hasn't linked yet: the promise, and the lens showing the kind of line Sōba puts there. */
export function bannerCard(): El {
  return stage(
    { glow: 'lens' },
    box(
      { flexDirection: 'column', gap: 18 },
      box(
        { fontSize: 68, letterSpacing: -2, lineHeight: 1.08, maxWidth: 900 },
        'Trading calls and alerts, on your glasses',
      ),
      box({ fontSize: 30, color: MUTED }, 'Forward a call here. Copy it with a tap. See how it ends.'),
    ),
    box(
      {
        flexDirection: 'column',
        gap: 10,
        alignSelf: 'flex-start',
        padding: '22px 28px',
        borderRadius: 18,
        background: BRAND.lensGround,
        color: BRAND.lens,
        fontSize: 26,
        fontFamily: 'monospace',
      },
      'Call · SOL long 3x',
      box({ opacity: 0.75 }, '▶ Copy $25 on Hyperliquid'),
    ),
  )
}

/** Calls waiting for you: the coin, the trade, who sent it. */
export interface CallRowData {
  symbol: string
  side: 'long' | 'short'
  leverage: number | null
  source: string
  age: string
}

export function callsCard(rows: CallRowData[], mode: Mode): El {
  const shown = rows.slice(0, 5)
  return stage(
    { right: ['Calls'], mode },
    box(
      { flexDirection: 'column', gap: 16, marginTop: 16 },
      ...(shown.length
        ? shown.map((r) =>
            box(
              { alignItems: 'center', gap: 18, fontSize: 30 },
              disc(coinLogo(r.symbol), 44),
              box(
                { width: 360, gap: 10, alignItems: 'baseline' },
                r.symbol,
                box(
                  { color: r.side === 'long' ? UP : DOWN, fontSize: 26 },
                  r.side === 'long' ? 'Long' : 'Short',
                ),
                r.leverage ? box({ color: MUTED, fontSize: 24 }, `${r.leverage}x`) : null,
              ),
              box({ flexGrow: 1, color: MUTED, fontSize: 26 }, r.source),
              box({ color: FAINT, fontSize: 24 }, r.age),
            ),
          )
        : [
            box({ fontSize: 40, color: MUTED }, 'No calls waiting'),
            box({ fontSize: 28, color: FAINT }, 'Forward a trading call to this chat.'),
          ]),
    ),
    box({}),
  )
}

/** Add money: each app, what's free where it trades, and what stands in the way. */
export interface MoneyRow {
  venue: VenueId
  freeUsd: number | null
  totalUsd: number | null
  /** "all on spot", "$9,988 free", or null when ready. */
  short: string | null
  /** The readiness state (`36-money-readiness.md`): ready, checking, unreadable, elsewhere… */
  state: string
}

/** A row's state in words and colour: green only when ready, quiet while reading, amber when something's in the way. */
const moneyState = (r: MoneyRow): { text: string; colour: string } =>
  r.state === 'ready'
    ? { text: 'Ready', colour: UP }
    : r.state === 'checking'
      ? { text: 'Checking…', colour: FAINT }
      : r.state === 'unreadable'
        ? { text: 'Can’t read it now', colour: FAINT }
        : { text: r.short ?? 'Needs money', colour: '#f4b93c' }
const unread = (r: MoneyRow) => r.state === 'checking' || r.state === 'unreadable'

export function moneyCard(rows: MoneyRow[], mode: Mode): El {
  return stage(
    { right: ['Add money'], mode },
    box(
      { flexDirection: 'column', gap: 16, marginTop: 16 },
      ...rows
        .slice(0, 5)
        .map((r) =>
          box(
            { alignItems: 'center', gap: 18, fontSize: 30 },
            disc(appLogo(r.venue), 44),
            box({ width: 300 }, VENUES[r.venue].name),
            box(
              { flexDirection: 'column', width: 300 },
              box({ fontSize: 20, color: FAINT }, 'Free to trade'),
              r.freeUsd === null || unread(r) ? '—' : formatUsd(r.freeUsd),
            ),
            box({ color: moneyState(r).colour, fontSize: 26 }, moneyState(r).text),
          ),
        ),
    ),
    box({}),
  )
}

/** A line icon (lucide's shapes, MIT), drawn in the lens green. */
const icon = (paths: string) =>
  img(
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="${BRAND.lens}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`,
    )}`,
    44,
  )
const FORWARD = '<path d="m15 17 5-5-5-5"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>'
const AT = '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>'
const MEGAPHONE = '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>'

const tile = (paths: string, title: string, line: string) =>
  box(
    {
      flexDirection: 'column',
      gap: 10,
      width: 330,
      padding: '24px 26px',
      borderRadius: 20,
      background: 'rgba(255,255,255,0.05)',
    },
    icon(paths),
    box({ fontSize: 28 }, title),
    box({ fontSize: 22, color: MUTED }, line),
  )

/** Linked: a welcome by name, and the three ways calls reach the glasses, as three tiles. */
export function welcomeCard(name: string, mode: Mode): El {
  return stage(
    { glow: 'lens', mode },
    box(
      { flexDirection: 'column', gap: 10 },
      box({ fontSize: 30, color: BRAND.lens }, 'Linked'),
      box(
        { fontSize: 76, letterSpacing: -2, lineHeight: 1.05, maxWidth: 1080 },
        `Welcome, ${name.slice(0, 28)}`,
      ),
    ),
    howToTiles(),
  )
}

function howToTiles(): El {
  return box(
    { gap: 22 },
    tile(FORWARD, 'Forward a call', 'From any chat or channel to me'),
    tile(AT, 'Tag me in a group', 'Reply to a call and mention me'),
    tile(MEGAPHONE, 'Add me to a channel', 'As admin: every call reaches you'),
  )
}

/** /help: the same three ways, under a title. */
export function howToCard(mode: Mode): El {
  return stage(
    { glow: 'lens', mode },
    box({ fontSize: 64, letterSpacing: -2, lineHeight: 1.05 }, 'Send me calls three ways'),
    howToTiles(),
  )
}

/** Where to send money: the app, the coin and network, the address, and its QR. */
export interface DepositData {
  venue: VenueId
  coin: string
  network: string
  address: string
  tag?: string
  /** "Polymarket ignores less than $2", or an exchange's warning. */
  note: string
}

export function depositCard(d: DepositData, mode: Mode): El {
  const qr = `data:image/svg+xml,${encodeURIComponent(qrSvg(d.tag ? `${d.address}` : d.address))}`
  const half = Math.ceil(d.address.length / 2)
  return stage(
    { right: ['Deposit'], mode },
    box(
      { alignItems: 'center', justifyContent: 'space-between', gap: 40 },
      box(
        { flexDirection: 'column', gap: 18, maxWidth: 680 },
        box(
          { alignItems: 'center', gap: 14, fontSize: 28, color: MUTED },
          disc(appLogo(d.venue), 44),
          VENUES[d.venue].name,
        ),
        box({ fontSize: 56, letterSpacing: -2, lineHeight: 1.05 }, `Send ${d.coin} on ${d.network}`),
        box(
          { flexDirection: 'column', fontSize: 28, fontFamily: 'monospace', color: INK, gap: 2 },
          d.address.length > 34 ? d.address.slice(0, half) : d.address,
          d.address.length > 34 ? d.address.slice(half) : null,
          d.tag ? box({ color: MUTED, fontSize: 24 }, `Tag / memo: ${d.tag}`) : null,
        ),
        box({ fontSize: 24, color: '#f4b93c' }, d.note),
      ),
      box({ padding: 18, borderRadius: 24, background: '#ffffff' }, img(qr, 300)),
    ),
    box({}),
  )
}

/** A copied call's trade, closed: what it made, entry to exit, how long, and whose call it was. */
export interface ResultData {
  symbol: string
  side: 'long' | 'short'
  leverage: number
  pct: number
  entry: number
  exit: number
  held: string | null
  source: string
  venue: VenueId
}

const price = (n: number) =>
  `$${n.toLocaleString('en-US', { maximumFractionDigits: n >= 1000 ? 1 : n >= 1 ? 3 : 6 })}`

export function resultCard(d: ResultData, mode: Mode): El {
  const up = d.pct >= 0
  return stage(
    {
      glow: up ? 'up' : 'down',
      right: [
        box(
          { alignItems: 'center', gap: 10 },
          img(appLogo(d.venue), 30, { borderRadius: 8 }),
          VENUES[d.venue].name,
        ),
      ],
      mode,
    },
    box(
      { flexDirection: 'column', gap: 6 },
      box(
        { alignItems: 'center', gap: 18, fontSize: 38 },
        disc(coinLogo(d.symbol), 56),
        d.symbol,
        box({ color: d.side === 'long' ? UP : DOWN }, d.side === 'long' ? 'Long' : 'Short'),
        box({ color: MUTED }, `${d.leverage}x`),
        box({ color: FAINT, fontSize: 28 }, '· closed'),
      ),
      box({ fontSize: 160, letterSpacing: -6, lineHeight: 1, color: up ? UP : DOWN }, pct(d.pct)),
    ),
    box(
      { alignItems: 'flex-end', justifyContent: 'space-between' },
      box(
        { gap: 48, fontSize: 26 },
        box(
          { flexDirection: 'column', gap: 4 },
          box({ color: FAINT, fontSize: 20 }, 'Entry'),
          price(d.entry),
        ),
        box({ flexDirection: 'column', gap: 4 }, box({ color: FAINT, fontSize: 20 }, 'Exit'), price(d.exit)),
        d.held
          ? box({ flexDirection: 'column', gap: 4 }, box({ color: FAINT, fontSize: 20 }, 'Held'), d.held)
          : null,
      ),
      box(
        {
          padding: '14px 22px',
          borderRadius: 14,
          background: BRAND.lensGround,
          color: BRAND.lens,
          fontSize: 22,
          fontFamily: 'monospace',
        },
        `Copied from ${d.source.slice(0, 28)}`,
      ),
    ),
  )
}
