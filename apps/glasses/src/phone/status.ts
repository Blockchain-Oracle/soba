import type { AlertSettings, GlassView, MicSource, Mode, ShortcutSummary, VenueId } from '@soba/core'
import { type Condition, fixHref, PAIRING, VENUES } from '@soba/core'
import { config } from '../config'
import './soba.css'

/**
 * The plugin's phone page (inside the Even app): the few things a phone is
 * for while the glasses are on. Before linking: the code and its browser handoff.
 * Linked: your apps in Real or Practice (one tap switches), alerts on or
 * paused, your shortcuts with a switch each, and unlink. Everything else (connecting apps, settings, history)
 * lives on the website; the glasses teach themselves.
 */

type ConnState = 'connecting' | 'open' | 'closed'
type Health = 'connecting' | 'live' | 'stale' | 'error'

interface PhoneState {
  conn: ConnState
  pairing: { userCode: string; verifyUrl: string; expiresAt: number } | null
  linkedAs: string | null
  /** Trying Sōba: its practice accounts lent to these glasses. */
  trying: boolean
  mode: Mode | null
  apps: {
    venue: string
    health: Health
    valueUsd: number | null
    connectionId?: string
    login?: string
    condition?: Condition
    warnings?: string[]
    money?: { copy: string; fixCopy: string | null }
  }[]
  /** Alert rules, mute and voice's microphone, from the server. */
  prefs: {
    mutedUntil: number | null
    alerts: AlertSettings
    mic: MicSource
    voice: boolean
    /** Telegram is linked (alerts go there while the glasses are off); null before the server says. */
    telegram: boolean | null
  } | null
  /** What the lens shows right now, mirrored on the phone. */
  lens: GlassView | null
  /** Shortcuts, each with its switch (made and edited on the website or by voice). */
  shortcuts: ShortcutSummary[]
  /** The glasses themselves, from the Even app's sensor: worn, off the face, or in their case. */
  glasses: 'on' | 'off' | 'case' | null
  /** When this page last had Sōba, for "Offline · since 14:05". */
  lastOnlineAt: number | null
}

const state: PhoneState = {
  conn: 'connecting',
  pairing: null,
  linkedAs: null,
  trying: false,
  mode: null,
  apps: [],
  prefs: null,
  lens: null,
  shortcuts: [],
  glasses: null,
  lastOnlineAt: null,
}

/** Sōba's mark, as on the website: 相 (from 相場, the market price) in deep ink on a pale mint tile. */
const MARK = `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#e3f1e9"/><g fill="none" stroke="#1c2523" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 22.5H28.5"/><path d="M19 11V53"/><path d="M18.5 24.5C16.5 31 13.5 36.5 9.5 41"/><path d="M19.5 26.5C22.5 29.5 25.5 32.5 28 35.5"/><path d="M38 13H52A2.5 2.5 0 0 1 54.5 15.5V48.5A2.5 2.5 0 0 1 52 51H38A2.5 2.5 0 0 1 35.5 48.5V15.5A2.5 2.5 0 0 1 38 13Z"/><path d="M35.5 26H54.5"/><path d="M35.5 38.5H54.5"/></g></svg>`

/** App logos ship inside the plugin (it may only reach Sōba's API). */
const LOGO: Record<VenueId, string> = {
  hyperliquid: 'hyperliquid.png',
  gram: 'gram.png',
  polymarket: 'polymarket.png',
  trust: 'trust.svg',
  binance: 'binance.svg',
  bybit: 'bybit.jpg',
  okx: 'okx.png',
  coinbase: 'coinbase.svg',
}

/** How long a link code lives, for its countdown bar. */
const CODE_TTL_MS = PAIRING.codeTtlMs

let root: HTMLElement | null = null
interface PhoneHandlers {
  unlink: () => boolean
  pair: () => boolean
  /** Try Sōba on these glasses (its practice accounts, lent). */
  tryIt: () => boolean
  mute: (on: boolean) => boolean
  network: () => boolean
  shortcut: (id: string, on: boolean) => boolean
}

let memberReady = false
let confirmingUnlink = false
let pending: 'unlink' | 'pair' | 'try' | null = null
let phoneError = ''

export function setPhoneError(message: string): void {
  pending = null
  phoneError = message
  render()
}

/** The website, for everything the glasses can't do (connecting apps, history, settings). */
const WEBSITE = config.webOrigin

export function mountPhone(handlers: PhoneHandlers): void {
  root = document.querySelector<HTMLDivElement>('#app')
  root?.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!target || target.disabled) return
    if (target.dataset.copy) {
      void copyLink(target, target.dataset.copy)
      return
    }
    const action = target.dataset.action
    if (state.conn !== 'open' || pending) return
    let sent = true
    if (action === 'pair' && state.trying) {
      sent = handlers.pair()
      if (sent) pending = 'pair'
    } else if (action === 'try' && !state.trying && !memberReady) {
      sent = handlers.tryIt()
      if (sent) pending = 'try'
    } else if (state.trying && action === 'alerts') {
      // Trying: alerts can be paused too, as the lens menu's Pause does.
      sent = handlers.mute(target.getAttribute('aria-checked') === 'true')
    } else if (memberReady) {
      if (action === 'unlink') confirmingUnlink = true
      if (action === 'keep') confirmingUnlink = false
      if (action === 'confirm-unlink' && confirmingUnlink) {
        sent = handlers.unlink()
        if (sent) pending = 'unlink'
      }
      if (action === 'alerts') sent = handlers.mute(target.getAttribute('aria-checked') === 'true')
      if (action === 'network' && target.getAttribute('aria-checked') !== 'true') sent = handlers.network()
      if (action === 'shortcut' && target.dataset.id) {
        sent = handlers.shortcut(target.dataset.id, target.getAttribute('aria-checked') !== 'true')
      }
    }
    phoneError = sent ? '' : 'Connection lost. Reconnect and try again.'
    render()
  })
  // The code's countdown bar moves on its own.
  setInterval(() => {
    if (!state.pairing || state.conn !== 'open') return
    const timer = root?.querySelector<HTMLElement>('.timer')
    if (!timer) return
    const fraction = Math.max(0, Math.min(1, (state.pairing.expiresAt - Date.now()) / CODE_TTL_MS))
    if (fraction === 0) render()
    else {
      timer.setAttribute('aria-valuenow', String(Math.round(fraction * 100)))
      const bar = timer.firstElementChild as HTMLElement | null
      if (bar) bar.style.width = `${fraction * 100}%`
    }
  }, 1_000)
  render()
}

export function setPhoneStatus(conn: ConnState): void {
  if (state.conn === 'open' && conn !== 'open') state.lastOnlineAt = Date.now()
  state.conn = conn
  if (conn !== 'open') {
    state.pairing = null
    memberReady = false
    confirmingUnlink = false
    pending = null
    phoneError = ''
  }
  render()
}

/** The glasses' own state, so the page says where they are, not only whether Sōba answers. */
export function setGlasses(glasses: PhoneState['glasses']): void {
  state.glasses = glasses
  render()
}

export function setPairing(pairing: PhoneState['pairing']): void {
  phoneError = ''
  state.pairing = pairing
  pending = null
  render()
}

export function setLinked(name: string | null): void {
  state.linkedAs = name
  memberReady = Boolean(name)
  confirmingUnlink = false
  pending = null
  if (name) state.pairing = null
  else {
    state.apps = []
    state.lens = null
    state.mode = null
    state.shortcuts = []
    state.prefs = null
  }
  render()
}

export function setTrying(on: boolean): void {
  state.trying = on
  pending = null
  phoneError = ''
  if (on) state.pairing = null
  render()
}

export function setPrefs(prefs: NonNullable<PhoneState['prefs']>): void {
  state.prefs = prefs
  render()
}

export function setLensView(view: GlassView): void {
  state.lens = view
  render()
}

export function setShortcuts(items: ShortcutSummary[]): void {
  state.shortcuts = items
  render()
}

export function setApps(mode: Mode, apps: PhoneState['apps']): void {
  state.mode = mode
  state.apps = apps
  render()
}

/** Which copy button just copied, so its label can say so for a moment. */
let copied: string | null = null

/**
 * Put a link on the clipboard (the Even app's view can't open the phone's
 * browser, and following a link would replace this page, which drives the
 * glasses). Falls back to a selected text field where the clipboard API is off.
 */
async function copyLink(button: HTMLElement, text: string): Promise<void> {
  let ok = false
  try {
    await navigator.clipboard.writeText(text)
    ok = true
  } catch {
    const field = document.createElement('textarea')
    field.value = text
    field.setAttribute('readonly', '')
    field.style.position = 'fixed'
    field.style.opacity = '0'
    document.body.appendChild(field)
    field.select()
    ok = document.execCommand('copy')
    field.remove()
  }
  copied = ok ? (button.dataset.copy ?? null) : null
  phoneError = ok ? '' : 'Copy failed. Open the address shown in your browser.'
  render()
  setTimeout(() => {
    copied = null
    render()
  }, 2_500)
}

/** A link inside a line (a fix, Add money): copied, like every link here, never opened. */
function inlineCopy(url: string, label: string): string {
  return `<button type="button" class="inline-copy" data-copy="${escapeHtml(url)}">${
    copied === url ? 'Copied' : `Copy ${escapeHtml(label.charAt(0).toLowerCase() + label.slice(1))} link`
  }</button>`
}

/** A button that copies a link; it says "Copied" for a moment after. */
function copyButton(url: string, label: string, primary = false): string {
  const done = copied === url
  return `<button type="button" class="button ${primary ? 'wide' : 'quiet'}" data-copy="${escapeHtml(url)}">${
    done ? 'Copied · paste it in your browser' : escapeHtml(label)
  }</button>`
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

function formatCode(code: string): string {
  const half = Math.ceil(code.length / 2)
  return `${code.slice(0, half)} ${code.slice(half)}`
}

function money(value: number | null): string {
  if (value === null) return ''
  return value >= 1_000_000
    ? `$${(value / 1_000_000).toFixed(2)}M`
    : `$${Math.round(value).toLocaleString('en-US')}`
}

function host(url: string): string {
  return url.replace(/^https?:\/\//, '').split('?')[0] ?? url
}

/** One app per row: logo, name, and its value (or a word when it isn't live). */
function appRows(): string {
  return state.apps
    .map((app) => {
      const venue = app.venue as VenueId
      const name = VENUES[venue]?.name ?? app.venue
      const logo = LOGO[venue] ? `<img src="${import.meta.env.BASE_URL}logos/${LOGO[venue]}" alt="" width="28" height="28">` : ''
      const right =
        state.conn === 'open' && (memberReady || state.trying) && app.health === 'live'
          ? `<span class="num">${escapeHtml(money(app.valueUsd))}</span>`
          : `<span class="tag ${app.health === 'error' ? 'bad' : ''}">${state.conn !== 'open' ? 'Offline' : app.health === 'error' ? 'Error' : app.health === 'stale' ? 'Stale' : '…'}</span>`
      const c = app.condition
      const href = c && fixHref(c)
      const status = c
        ? `<small>${escapeHtml(c.copy)}${href && c.fixCopy ? ` · ${inlineCopy(new URL(href, config.webOrigin).href, c.fixCopy)}` : ''}</small>`
        : app.money
          ? // Money isn't where it trades: the line, and its own fix (a move, or Add money) on the
            // app's page in the world being viewed.
            `<small>${escapeHtml(app.money.copy)} · ${inlineCopy(
              new URL(`/app/${venue}?world=${state.mode ?? 'live'}`, config.webOrigin).href,
              app.money.fixCopy ?? 'Add money',
            )}</small>`
          : ''
      const warnings = (app.warnings ?? []).map((w) => `<small>${escapeHtml(w)}</small>`).join('')
      return `<li class="app"><span class="app-name">${logo}<span>${escapeHtml(name)}${status}${warnings}</span></span>${right}</li>`
    })
    .join('')
}

/** Real / Practice as a two-way switch; tapping the other one switches the whole account. */
function networkSwitch(): string {
  const mode = state.mode
  if (!mode) return ''
  return `
    <div class="seg" role="radiogroup" aria-label="Network">
      <button type="button" role="radio" data-action="network" ${disabledMember()} aria-checked="${mode === 'live'}"><span class="dot ok"></span>Real</button>
      <button type="button" role="radio" data-action="network" ${disabledMember()} aria-checked="${mode === 'test'}"><span class="dot practice"></span>Practice</button>
    </div>`
}

/** Alerts and trade requests on the lens: on, or paused (with when they come back). */
function alertsRow(): string {
  const prefs = state.prefs
  if (!prefs) return ''
  const until = prefs.mutedUntil !== null && prefs.mutedUntil > Date.now() ? prefs.mutedUntil : null
  const time =
    until === null ? '' : new Date(until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  // Where they go: the glasses, and Telegram while they're off when it's linked.
  const where =
    until !== null
      ? `Paused till ${time}`
      : state.trying || prefs.telegram === null
        ? 'On your glasses'
        : prefs.telegram
          ? 'On your glasses, and Telegram when they’re off'
          : `On your glasses only · ${inlineCopy(new URL('/app/settings?tab=telegram', config.webOrigin).href, 'Link Telegram')}`
  return `
    <section class="card row-card">
      <span class="row-title">Alerts and requests<span class="sub${until === null ? '' : ' warn'}">${where}</span></span>
      <button type="button" class="switch" role="switch" data-action="alerts" ${state.conn === 'open' && (memberReady || state.trying) && !pending ? '' : 'disabled'} aria-checked="${until === null}" aria-label="Alerts and trade requests on the glasses"><span></span></button>
    </section>`
}

/** Shortcuts, one row each: its name, its rule in a sentence, and a switch. */
function shortcutsCard(): string {
  if (state.shortcuts.length === 0) return ''
  const rows = state.shortcuts
    .map(
      (s) => `
      <li class="shortcut">
        <span class="row-title">${escapeHtml(s.name)}<span class="sub">${escapeHtml(s.sentence)}</span></span>
        <button type="button" class="switch" role="switch" data-action="shortcut" ${disabledMember()} data-id="${escapeHtml(s.id)}" aria-checked="${s.on}" aria-label="${escapeHtml(s.name)}"><span></span></button>
      </li>`,
    )
    .join('')
  return `
    <section class="card">
      <span class="label">Shortcuts</span>
      <ul class="shortcuts">${rows}</ul>
      ${copyButton(`${WEBSITE}/app/automate`, 'Copy link to make one')}
    </section>`
}

/**
 * The lens, mirrored: the same words in the same green as the G2 shows them,
 * on black glass (2:1, like the 576×288 display), with a slow scan of light.
 */
function lensMirror(): string {
  const v = state.lens
  if (!v || state.conn !== 'open') return ''
  const lines = v.body.map((l) => `<p class="lens-line ${l.tone}">${escapeHtml(l.text)}</p>`).join('')
  return `
    <section class="lens" aria-label="On your glasses now">
      <div class="lens-head"><span>${escapeHtml(v.headerLeft)}</span><span>${escapeHtml(v.headerRight)}</span></div>
      <div class="lens-body">${lines}</div>
      ${v.hint ? `<p class="lens-hint">${escapeHtml(v.hint)}</p>` : ''}
    </section>`
}

function disabledMember(): string {
  return state.conn === 'open' && memberReady && !pending ? '' : 'disabled'
}

/** "14:05", in the phone's own clock. */
const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/**
 * Two facts, not one "Online": whether Sōba answers (and since when it hasn't),
 * and where the glasses are. A pair in its case can still be managed from here.
 */
function header(): string {
  const since = state.conn === 'closed' && state.lastOnlineAt ? ` · since ${clock(state.lastOnlineAt)}` : ''
  const label =
    state.conn === 'open' ? 'Online' : state.conn === 'connecting' ? 'Connecting' : `Offline${since}`
  const tone = state.conn === 'open' ? 'ok' : state.conn === 'closed' ? 'bad' : ''
  const glasses =
    state.glasses === 'on'
      ? 'Glasses on'
      : state.glasses === 'off'
        ? 'Glasses off'
        : state.glasses === 'case'
          ? 'In the case'
          : ''
  return `
    <header class="header">
      <h1 class="brand">${MARK}Sōba</h1>
      <span class="status"><span class="dot ${tone}"></span>${label}${glasses ? `<span class="sep">·</span>${glasses}` : ''}</span>
    </header>`
}

function render(): void {
  if (!root) return
  let body = ''
  if (state.trying) {
    body = `
      ${lensMirror()}
      <section class="card">
        <span class="badge">Trying · Practice</span>
        <span class="dim">Practice accounts Sōba lends you. Nothing to set up, no real money.</span>
        <button type="button" class="button" data-action="pair" ${state.conn !== 'open' || pending ? 'disabled' : ''}>${pending ? 'Getting your code…' : 'Link these glasses'}</button>
        <ul class="apps">${appRows()}</ul>
      </section>
      ${alertsRow()}`
  } else if (state.linkedAs) {
    body = `
      ${lensMirror()}
      <section class="card">
        ${networkSwitch()}
        ${
          state.apps.length
            ? `<ul class="apps">${appRows()}</ul>`
            : copyButton(`${WEBSITE}/app?connect=apps`, 'Copy link to connect an app', true)
        }
      </section>
      ${state.conn === 'open' ? '' : '<p class="dim offline-note">Switches wait until Sōba is back. This page reconnects by itself.</p>'}
      ${alertsRow()}
      ${shortcutsCard()}
      <footer class="foot">
        <span>${escapeHtml(state.linkedAs)}</span>
        <span>${escapeHtml(host(WEBSITE))}</span>
        <button type="button" class="link-button" data-action="unlink" ${disabledMember()}>Unlink</button>
      </footer>
      ${
        confirmingUnlink
          ? `<section class="card" aria-label="Confirm unlink">
        <strong>Unlink this pair?</strong><span>You can link it again with a new code.</span>
        <button type="button" class="button" data-action="confirm-unlink" ${disabledMember()}>${pending ? 'Unlinking…' : 'Unlink this pair'}</button>
        <button type="button" class="button quiet" data-action="keep" ${disabledMember()}>Keep linked</button>
      </section>`
          : ''
      }`
  } else if (state.conn !== 'open') {
    body = `<section class="card hero"><strong>${state.conn === 'closed' ? 'Sōba is offline' : 'Connecting to Sōba…'}</strong><span>Pairing needs an internet connection. This page retries automatically.</span></section>`
  } else if (state.pairing && state.pairing.expiresAt <= Date.now()) {
    body =
      '<section class="card hero"><strong>Link code expired</strong><span>Waiting for a new code…</span></section>'
  } else if (state.pairing) {
    const { userCode, verifyUrl, expiresAt } = state.pairing
    const left = Math.max(0, Math.min(1, (expiresAt - Date.now()) / CODE_TTL_MS))
    body = `
      <section class="card hero">
        <span class="label">Link your glasses</span>
        <span class="code">${escapeHtml(formatCode(userCode))}</span>
        <span class="dim">at ${escapeHtml(host(verifyUrl))}</span>
        <div class="timer" role="progressbar" aria-label="Code time left" aria-valuenow="${Math.round(left * 100)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${left * 100}%"></span></div>
        <a class="button wide" href="${escapeHtml(verifyUrl)}" target="_blank" rel="noopener noreferrer">Open link page</a>
        ${copyButton(verifyUrl, 'Copy link')}
        <span class="dim">Linking shows your own accounts on these glasses. You sign in on the website.</span>
      </section>
      <section class="card">
        <strong>Or try it first</strong>
        <span class="dim">Practice accounts Sōba lends you. Nothing to set up.</span>
        <button type="button" class="button quiet" data-action="try" ${pending ? 'disabled' : ''}>${pending === 'try' ? 'Starting…' : 'Try on the glasses'}</button>
      </section>`
  } else {
    body = '<section class="card hero"><span class="label">Getting your code…</span></section>'
  }

  root.innerHTML = `<main class="page">${header()}${phoneError ? `<p role="status">${escapeHtml(phoneError)}</p>` : ''}${body}</main>`
}
