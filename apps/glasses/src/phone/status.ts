import { ALERTS, type AlertSettings, type MicSource, type Mode, VENUES, type VenueId } from '@soba/core'
import { renderSVG } from 'uqr'
import { config } from '../config'
import './even-tokens.css'

/**
 * The plugin's phone page (inside the Even app). It mirrors what the glasses
 * say and adds the phone-only extras: the link code with a QR and its
 * countdown, the connected apps and their health, the website, a privacy note
 * and unlink. Account setup itself happens on the Sōba website (the Even
 * WebView can't open other apps or finish OAuth logins).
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
  /** Alert rules, mute and voice's microphone (P3), from the server. */
  prefs: { mutedUntil: number | null; alerts: AlertSettings; mic: MicSource; voice: boolean } | null
}

const state: PhoneState = {
  conn: 'connecting',
  pairing: null,
  linkedAs: null,
  demo: false,
  mode: null,
  apps: [],
  prefs: null,
}
let root: HTMLElement | null = null
interface PhoneHandlers {
  unlink: () => void
  mute: (on: boolean) => void
  mic: (source: MicSource) => void
}
let handlers: PhoneHandlers = { unlink: () => {}, mute: () => {}, mic: () => {} }

/** The website, for everything the glasses can't do (connecting apps, history, settings). */
const WEBSITE = config.webOrigin

const HEALTH_LABEL: Record<Health, string> = {
  live: 'Live',
  connecting: 'Connecting',
  stale: 'Not updating',
  error: 'Not working: see the website',
}

export function mountPhone(actions: PhoneHandlers): void {
  handlers = actions
  root = document.querySelector<HTMLDivElement>('#app')
  root?.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    if (target.closest('[data-action="unlink"]')) handlers.unlink()
    const mute = target.closest<HTMLElement>('[data-action="mute"]')
    if (mute) handlers.mute(mute.dataset.on === '1')
    const mic = target.closest<HTMLElement>('[data-action="mic"]')
    if (mic && state.prefs) {
      const source = mic.dataset.source === 'phone' ? 'phone' : 'glasses'
      state.prefs = { ...state.prefs, mic: source }
      handlers.mic(source)
      render()
    }
  })
  // The code's countdown ticks on its own.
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

export function setApps(mode: Mode, apps: PhoneState['apps']): void {
  state.mode = mode
  state.apps = apps
  render()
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

function countdown(expiresAt: number): string {
  const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000))
  if (left === 0) return 'A new code is on its way'
  return `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
}

function host(url: string): string {
  return url.replace(/^https?:\/\//, '').split('?')[0] ?? url
}

function appRows(): string {
  const modeLabel = state.mode === 'test' ? 'Practice' : 'Live'
  if (state.apps.length === 0)
    return `<li class="dim">No ${modeLabel} apps yet. Connect one on the website.</li>`
  return state.apps
    .map((app) => {
      const name = VENUES[app.venue as VenueId]?.name ?? app.venue
      const dot = app.health === 'live' ? 'ok' : app.health === 'error' ? 'bad' : ''
      const right = app.health === 'live' ? money(app.valueUsd) : HEALTH_LABEL[app.health]
      return `<li class="row"><span><span class="dot ${dot}"></span>${escapeHtml(name)}</span><span class="dim">${escapeHtml(right)}</span></li>`
    })
    .join('')
}

/** P3: whether alerts are on, what fires them, and one button to mute or unmute. */
function alertsCard(): string {
  const prefs = state.prefs
  if (!prefs) return ''
  const until = prefs.mutedUntil !== null && prefs.mutedUntil > Date.now() ? prefs.mutedUntil : null
  const { liquidation, move, odds, fills } = prefs.alerts
  const rules = [
    liquidation.on && `liquidation within ${liquidation.withinPct}%`,
    move.on && `moves of ${move.pct}% on margin`,
    odds.on && `bet odds moving ${odds.points}¢`,
    fills.on && 'fills',
  ].filter(Boolean)
  const time =
    until === null ? '' : new Date(until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `
      <section class="card">
        <span class="label">Alerts</span>
        <p style="margin:0">${until === null ? 'On' : `Muted till ${time}`}</p>
        <p class="dim" style="margin:0">${rules.length ? escapeHtml(`On your glasses for ${rules.join(', ')}.`) : 'Every rule is off.'} Change them on the website, under Alerts.</p>
        <button type="button" class="button" data-action="mute" data-on="${until === null ? '1' : '0'}">${
          until === null ? `Mute for ${ALERTS.muteMs / 60_000} minutes` : 'Unmute alerts'
        }</button>
      </section>`
}

/** P3: how to talk to Sōba, and which microphone it listens with. */
function voiceCard(questionsOnly = false): string {
  const prefs = state.prefs
  if (prefs && !prefs.voice) {
    return `
      <section class="card">
        <span class="label">Voice</span>
        <p class="dim" style="margin:0">Voice isn’t set up on this server yet.</p>
      </section>`
  }
  const examples = questionsOnly
    ? '“How’s the PnL?” or “What’s ETH at?”'
    : '“How’s my PnL?”, “Close half my ETH” or “Alert me if BTC hits 70k”.'
  const mic = prefs?.mic ?? 'glasses'
  const choice = prefs
    ? `
        <div class="choice" role="group" aria-label="Microphone">
          <button type="button" data-action="mic" data-source="glasses" aria-pressed="${mic === 'glasses'}">Glasses mic</button>
          <button type="button" data-action="mic" data-source="phone" aria-pressed="${mic === 'phone'}">Phone mic</button>
        </div>`
    : ''
  return `
      <section class="card">
        <span class="label">Voice</span>
        <p style="margin:0">Hold the temple and speak. Let go to see the answer.</p>
        <p class="dim" style="margin:0">${escapeHtml(examples)} ${questionsOnly ? '' : 'Trades and alerts show a read-back first; a tap sends them.'}</p>${choice}
      </section>`
}

function render(): void {
  if (!root) return
  const conn =
    state.conn === 'open'
      ? '<span class="dot ok"></span>Connected'
      : state.conn === 'connecting'
        ? '<span class="dot"></span>Connecting…'
        : '<span class="dot bad"></span>Offline, retrying…'

  let body = ''
  if (state.linkedAs) {
    const modeLabel = state.mode === 'test' ? 'Practice' : 'Live'
    body = `
      <section class="card">
        <span class="label">Linked</span>
        <p style="margin:0">Signed in as ${escapeHtml(state.linkedAs)}.</p>
      </section>
      <section class="card">
        <span class="label">${modeLabel} apps</span>
        <ul class="list">${appRows()}</ul>
        <p class="dim" style="margin:0">Switch Live / Practice from the glasses menu: tap, then hold.</p>
      </section>${alertsCard()}${voiceCard()}
      <section class="card">
        <span class="label">More on the website</span>
        <p class="dim" style="margin:0">Connect apps, see history and activity, manage your glasses.</p>
        <a href="${escapeHtml(WEBSITE)}/app">${escapeHtml(host(WEBSITE))}</a>
      </section>
      <section class="card">
        <span class="label">Privacy</span>
        <p class="dim" style="margin:0">Sōba never holds your money and its keys can’t withdraw. Nothing trades without your tap on the glasses.</p>
        <button type="button" class="link-button" data-action="unlink">Unlink these glasses</button>
      </section>`
  } else if (state.demo) {
    body = `
      <section class="card">
        <span class="label">Live demo</span>
        <p style="margin:0">Your glasses show real public accounts, read-only.</p>
        <ul class="list">${appRows()}</ul>
      </section>${voiceCard(true)}
      <section class="card">
        <span class="label">Use your own</span>
        <p class="dim" style="margin:0">On the glasses, go to the last card and tap Link your own glasses. Then sign in on the website.</p>
        <a href="${escapeHtml(WEBSITE)}/signin">${escapeHtml(host(WEBSITE))}</a>
      </section>`
  } else if (state.pairing) {
    const { userCode, verifyUrl, expiresAt } = state.pairing
    body = `
      <section class="card">
        <span class="label">Link your glasses</span>
        <p class="dim" style="margin:0">Open this on any browser and sign in. The code is filled in for you.</p>
        <div class="qr">${renderSVG(verifyUrl, { border: 0 })}</div>
        <span class="code">${escapeHtml(formatCode(userCode))}</span>
        <span class="dim">${countdown(expiresAt)}</span>
        <a href="${escapeHtml(verifyUrl)}">${escapeHtml(host(verifyUrl))}</a>
      </section>
      <section class="card">
        <span class="label">Just looking?</span>
        <p class="dim" style="margin:0">On the glasses, tap the first card to try a live demo on real public accounts.</p>
      </section>`
  } else {
    body = '<section class="card"><span class="dim">Getting your code…</span></section>'
  }

  root.innerHTML = `
    <main class="page">
      <header style="display:flex;justify-content:space-between;align-items:center">
        <h1 class="title">Sōba</h1>
        <span class="status">${conn}</span>
      </header>
      ${body}
    </main>`
}
