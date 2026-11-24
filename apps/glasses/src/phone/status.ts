import { renderSVG } from 'uqr'
import './even-tokens.css'

/**
 * The plugin's phone page (inside the Even app). It mirrors what the glasses
 * say and gives the phone-only extras: a QR for the link code and a status
 * line. Account setup itself happens on the Sōba website (the Even WebView
 * can't open other apps or finish OAuth logins).
 */

type ConnState = 'connecting' | 'open' | 'closed'

interface PhoneState {
  conn: ConnState
  pairing: { userCode: string; verifyUrl: string } | null
  linkedAs: string | null
}

const state: PhoneState = { conn: 'connecting', pairing: null, linkedAs: null }
let root: HTMLElement | null = null

export function mountPhone(): void {
  root = document.querySelector<HTMLDivElement>('#app')
  render()
}

export function setPhoneStatus(conn: ConnState): void {
  state.conn = conn
  render()
}

export function setPairing(pairing: { userCode: string; verifyUrl: string } | null): void {
  state.pairing = pairing
  render()
}

export function setLinked(name: string | null): void {
  state.linkedAs = name
  if (name) state.pairing = null
  render()
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

function formatCode(code: string): string {
  const half = Math.ceil(code.length / 2)
  return `${code.slice(0, half)} ${code.slice(half)}`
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
    body = `
      <section class="card">
        <span class="label">Linked</span>
        <p style="margin:0">Signed in as ${escapeHtml(state.linkedAs)}.</p>
        <p class="dim" style="margin:0">Connect exchanges, wallets and Telegram on the Sōba website. Your glasses update on their own.</p>
      </section>`
  } else if (state.pairing) {
    const { userCode, verifyUrl } = state.pairing
    body = `
      <section class="card">
        <span class="label">Link your glasses</span>
        <p class="dim" style="margin:0">Open this on any browser and sign in. The code is filled in for you.</p>
        <div class="qr">${renderSVG(verifyUrl, { border: 0 })}</div>
        <span class="code">${escapeHtml(formatCode(userCode))}</span>
        <a href="${escapeHtml(verifyUrl)}">${escapeHtml(verifyUrl.replace(/^https?:\/\//, '').split('?')[0] ?? '')}</a>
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
