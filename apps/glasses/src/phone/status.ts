import type { AlertSettings, GlassView, MicSource, Mode, ShortcutSummary, VenueId } from '@soba/core'
import { VENUES } from '@soba/core'
import { config } from '../config'
import './soba.css'

/**
 * The plugin's phone page (inside the Even app): the few things a phone is
 * for while the glasses are on. Before linking: the code, big, and its QR.
 * Linked: your apps on Mainnet or Testnet (one tap switches), alerts on or
 * paused, your shortcuts with a switch each, and unlink. Everything else (connecting apps, settings, history)
 * lives on the website; the glasses teach themselves.
 */

type ConnState = 'connecting' | 'open' | 'closed'
type Health = 'connecting' | 'live' | 'stale' | 'error'

interface PhoneState {
  conn: ConnState
  pairing: { userCode: string; verifyUrl: string; expiresAt: number } | null
  linkedAs: string | null
  /** Watching the public demo (not linked). */
  demo: boolean
  mode: Mode | null
  apps: { venue: string; health: Health; valueUsd: number | null }[]
  /** Alert rules, mute and voice's microphone, from the server. */
  prefs: { mutedUntil: number | null; alerts: AlertSettings; mic: MicSource; voice: boolean } | null
  /** What the lens shows right now, mirrored on the phone. */
  lens: GlassView | null
  /** Shortcuts, each with its switch (made and edited on the website or by voice). */
  shortcuts: ShortcutSummary[]
}

const state: PhoneState = {
  conn: 'connecting',
  pairing: null,
  linkedAs: null,
  demo: false,
  mode: null,
  apps: [],
  prefs: null,
  lens: null,
  shortcuts: [],
}

/** Sōba's mark, as on the website: a tiny lit lens, three lines of green light on black glass. */
const MARK = `<svg viewBox="0 0 32 16" aria-hidden="true"><rect width="32" height="16" rx="4" fill="#010604"/><rect x="0.5" y="0.5" width="31" height="15" rx="3.5" fill="none" stroke="#7dffb4" stroke-opacity="0.22"/><rect x="5" y="4" width="15" height="1.8" rx="0.9" fill="#7dffb4"/><rect x="5" y="7.2" width="10" height="1.8" rx="0.9" fill="#7dffb4" fill-opacity="0.7"/><rect x="5" y="10.4" width="6" height="1.8" rx="0.9" fill="#7dffb4" fill-opacity="0.4"/></svg>`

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
const CODE_TTL_MS = 10 * 60_000

let root: HTMLElement | null = null
interface PhoneHandlers {
  unlink: () => void
  mute: (on: boolean) => void
  /** Switch the account between Mainnet and Testnet (it lives here, not on the glasses menu). */
  network: () => void
  /** Switch a shortcut on or off. */
  shortcut: (id: string, on: boolean) => void
}
let handlers: PhoneHandlers = { unlink: () => {}, mute: () => {}, network: () => {}, shortcut: () => {} }

/** The website, for everything the glasses can't do (connecting apps, history, settings). */
const WEBSITE = config.webOrigin

export function mountPhone(actions: Partial<PhoneHandlers>): void {
  // Anything not wired does nothing, rather than throwing on a tap.
  handlers = { ...handlers, ...actions }
  root = document.querySelector<HTMLDivElement>('#app')
  root?.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    if (target.closest('[data-action="unlink"]')) handlers.unlink()
    const copy = target.closest<HTMLElement>('[data-copy]')
    if (copy?.dataset.copy) void copyLink(copy, copy.dataset.copy)
    const alerts = target.closest<HTMLElement>('[data-action="alerts"]')
    // The switch reads "alerts on": turning it off pauses them.
    if (alerts) handlers.mute(alerts.getAttribute('aria-checked') === 'true')
    const network = target.closest<HTMLElement>('[data-action="network"]')
    if (network && network.getAttribute('aria-checked') !== 'true') handlers.network()
    const shortcut = target.closest<HTMLElement>('[data-action="shortcut"]')
    if (shortcut?.dataset.id) {
      const on = shortcut.getAttribute('aria-checked') !== 'true'
      // Flip at once; the server's list confirms it a moment later.
      state.shortcuts = state.shortcuts.map((s) => (s.id === shortcut.dataset.id ? { ...s, on } : s))
      render()
      handlers.shortcut(shortcut.dataset.id, on)
    }
  })
  // The code's countdown bar moves on its own.
  setInterval(() => {
    if (state.pairing) render()
  }, 1_000)
  render()
}

export function setPhoneStatus(conn: ConnState): void {
  state.conn = conn
  render()
}

export function setPairing(pairing: PhoneState['pairing']): void {
  state.pairing = pairing
  render()
}

export function setLinked(name: string | null): void {
  state.linkedAs = name
  if (name) state.pairing = null
  else state.apps = []
  render()
}

export function setDemo(on: boolean): void {
  state.demo = on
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
  render()
  setTimeout(() => {
    copied = null
    render()
  }, 2_500)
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
      const logo = LOGO[venue] ? `<img src="/logos/${LOGO[venue]}" alt="" width="28" height="28">` : ''
      const right =
        app.health === 'live'
          ? `<span class="num">${escapeHtml(money(app.valueUsd))}</span>`
          : `<span class="tag ${app.health === 'error' ? 'bad' : ''}">${app.health === 'error' ? 'Error' : app.health === 'stale' ? 'Stale' : '…'}</span>`
      return `<li class="app"><span class="app-name">${logo}${escapeHtml(name)}</span>${right}</li>`
    })
    .join('')
}

/** Mainnet / Testnet as a two-way switch; tapping the other one switches the whole account. */
function networkSwitch(): string {
  const mode = state.mode ?? 'live'
  return `
    <div class="seg" role="radiogroup" aria-label="Network">
      <button type="button" role="radio" data-action="network" aria-checked="${mode === 'live'}"><span class="dot ok"></span>Mainnet</button>
      <button type="button" role="radio" data-action="network" aria-checked="${mode === 'test'}"><span class="dot warn"></span>Testnet</button>
    </div>`
}

/** Alerts and trade requests on the lens: on, or paused (with when they come back). */
function alertsRow(): string {
  const prefs = state.prefs
  if (!prefs) return ''
  const until = prefs.mutedUntil !== null && prefs.mutedUntil > Date.now() ? prefs.mutedUntil : null
  const time =
    until === null ? '' : new Date(until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `
    <section class="card row-card">
      <span class="row-title">Alerts and requests${until === null ? '' : `<span class="sub">Paused till ${time}</span>`}</span>
      <button type="button" class="switch" role="switch" data-action="alerts" aria-checked="${until === null}" aria-label="Alerts and trade requests on the glasses"><span></span></button>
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
        <button type="button" class="switch" role="switch" data-action="shortcut" data-id="${escapeHtml(s.id)}" aria-checked="${s.on}" aria-label="${escapeHtml(s.name)}"><span></span></button>
      </li>`,
    )
    .join('')
  return `
    <section class="card">
      <span class="label">Shortcuts</span>
      <ul class="shortcuts">${rows}</ul>
      ${copyButton(`${WEBSITE}/app/shortcuts`, 'Copy link to make one')}
    </section>`
}

/**
 * The lens, mirrored: the same words in the same green as the G2 shows them,
 * on black glass (2:1, like the 576×288 display), with a slow scan of light.
 */
function lensMirror(): string {
  const v = state.lens
  if (!v) return ''
  const lines = v.body.map((l) => `<p class="lens-line ${l.tone}">${escapeHtml(l.text)}</p>`).join('')
  return `
    <section class="lens" aria-label="On your glasses now">
      <div class="lens-head"><span>${escapeHtml(v.headerLeft)}</span><span>${escapeHtml(v.headerRight)}</span></div>
      <div class="lens-body">${lines}</div>
      ${v.hint ? `<p class="lens-hint">${escapeHtml(v.hint)}</p>` : ''}
    </section>`
}

function header(): string {
  const label = state.conn === 'open' ? 'Online' : state.conn === 'connecting' ? 'Connecting' : 'Offline'
  const tone = state.conn === 'open' ? 'ok' : state.conn === 'closed' ? 'bad' : ''
  return `
    <header class="header">
      <h1 class="brand">${MARK}Sōba</h1>
      <span class="status"><span class="dot ${tone}"></span>${label}</span>
    </header>`
}

function render(): void {
  if (!root) return
  let body = ''
  if (state.linkedAs) {
    body = `
      ${lensMirror()}
      <section class="card">
        ${networkSwitch()}
        ${
          state.apps.length
            ? `<ul class="apps">${appRows()}</ul>`
            : copyButton(`${WEBSITE}/app/apps`, 'Copy link to connect an app', true)
        }
      </section>
      ${alertsRow()}
      ${shortcutsCard()}
      <footer class="foot">
        <span>${escapeHtml(state.linkedAs)}</span>
        <span>${escapeHtml(host(WEBSITE))}</span>
        <button type="button" class="link-button" data-action="unlink">Unlink</button>
      </footer>`
  } else if (state.demo) {
    body = `
      ${lensMirror()}
      <section class="card">
        <span class="badge">Demo · read-only</span>
        <ul class="apps">${appRows()}</ul>
      </section>`
  } else if (state.pairing) {
    const { userCode, verifyUrl, expiresAt } = state.pairing
    const left = Math.max(0, Math.min(1, (expiresAt - Date.now()) / CODE_TTL_MS))
    body = `
      <section class="card hero">
        <span class="label">Link your glasses</span>
        <span class="code">${escapeHtml(formatCode(userCode))}</span>
        <span class="dim">at ${escapeHtml(host(verifyUrl))}</span>
        <div class="timer" role="progressbar" aria-label="Code time left" aria-valuenow="${Math.round(left * 100)}" aria-valuemin="0" aria-valuemax="100"><span style="width:${left * 100}%"></span></div>
        ${copyButton(verifyUrl, 'Copy link', true)}
      </section>`
  } else {
    body = '<section class="card hero"><span class="label">Getting your code…</span></section>'
  }

  root.innerHTML = `<main class="page">${header()}${body}</main>`
}
