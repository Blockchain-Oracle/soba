import {
  type AlertNotice,
  type Card,
  fitCard,
  type GlassView,
  type MirrorMessage,
  type Mode,
  type Portfolio,
  type SessionSummary,
  type Ticker,
} from '@soba/core'
import type { WSContext } from 'hono/ws'

/**
 * Per-user fan-out to the website: what the glasses show, whether they are
 * online, the live portfolio, mode switches and new activity. In-process (one
 * API instance); swap for Postgres LISTEN/NOTIFY or Redis pub/sub if the API
 * ever runs as several processes.
 */
interface UserChannel {
  mirrors: Set<WSContext>
  glasses: number
  lastView: GlassView | null
  lastViewAt: number
  lastSummary: SessionSummary | null
  lastPortfolio: Portfolio | null
  lastDeck: Card[] | null
  lastTicker: Ticker | null
}

const channels = new Map<string, UserChannel>()
/** In-process listeners for new Activity (the glasses' Notifications), per user. */
const activityListeners = new Map<string, Set<() => void>>()

function channel(userId: string): UserChannel {
  let ch = channels.get(userId)
  if (!ch) {
    ch = {
      mirrors: new Set(),
      glasses: 0,
      lastView: null,
      lastViewAt: 0,
      lastSummary: null,
      lastPortfolio: null,
      lastDeck: null,
      lastTicker: null,
    }
    channels.set(userId, ch)
  }
  return ch
}

function send(ws: WSContext, message: MirrorMessage): void {
  ws.send(JSON.stringify(message))
}

function broadcast(ch: UserChannel, message: MirrorMessage): void {
  if (ch.mirrors.size === 0) return
  const text = JSON.stringify(message)
  for (const ws of ch.mirrors) ws.send(text)
}

export const hub = {
  glassesOnline(userId: string): void {
    const ch = channel(userId)
    ch.glasses += 1
    broadcast(ch, { t: 'presence', glasses: 'online', at: Date.now() })
  },

  glassesOffline(userId: string): void {
    const ch = channel(userId)
    ch.glasses = Math.max(0, ch.glasses - 1)
    if (ch.glasses === 0) broadcast(ch, { t: 'presence', glasses: 'offline', at: Date.now() })
  },

  glassesCount(userId: string): number {
    return channels.get(userId)?.glasses ?? 0
  },

  publishView(userId: string, view: GlassView): void {
    const ch = channel(userId)
    ch.lastView = view
    ch.lastViewAt = Date.now()
    broadcast(ch, { t: 'view', view, at: ch.lastViewAt })
  },

  publishSummary(userId: string, summary: SessionSummary): void {
    const ch = channel(userId)
    ch.lastSummary = summary
    broadcast(ch, { t: 'summary', summary })
  },

  publishPortfolio(userId: string, portfolio: Portfolio): void {
    const ch = channel(userId)
    ch.lastPortfolio = portfolio
    broadcast(ch, { t: 'portfolio', portfolio })
  },

  publishMode(userId: string, mode: Mode): void {
    const ch = channels.get(userId)
    if (ch) {
      ch.lastPortfolio = null
      broadcast(ch, { t: 'mode', mode })
    }
  },

  /** The public demo's deck, as its glasses would show it (the landing lens draws it). */
  publishDeck(userId: string, cards: Card[]): void {
    const ch = channel(userId)
    // Trimmed to the lens's limits, as the glasses get them (the web lens parses the same schema).
    cards = cards.map(fitCard)
    ch.lastDeck = cards
    broadcast(ch, { t: 'deck', cards, at: Date.now() })
  },

  publishTicker(userId: string, ticker: Ticker): void {
    const ch = channel(userId)
    ch.lastTicker = ticker
    broadcast(ch, { t: 'ticker', ticker })
  },

  mirrorCount(userId: string): number {
    return channels.get(userId)?.mirrors.size ?? 0
  },

  /** Something new in Activity: the website refetches it, the glasses refresh their Notifications. */
  publishActivity(userId: string): void {
    const ch = channels.get(userId)
    if (ch) broadcast(ch, { t: 'activity', at: Date.now() })
    for (const listener of activityListeners.get(userId) ?? []) listener()
  },

  /** Hear about new Activity for a user (the glasses gateway). Returns the way to stop. */
  onActivity(userId: string, listener: () => void): () => void {
    let set = activityListeners.get(userId)
    if (!set) {
      set = new Set()
      activityListeners.set(userId, set)
    }
    set.add(listener)
    return () => {
      set.delete(listener)
      if (set.size === 0) activityListeners.delete(userId)
    }
  },

  /** An alert fired: open tabs show it as a toast (it is in Activity too). */
  publishAlert(userId: string, alert: AlertNotice): void {
    const ch = channels.get(userId)
    if (ch) broadcast(ch, { t: 'alert', alert })
  },

  /** The watchlist changed off the website (a spoken alert): open tabs refetch it. */
  publishWatchlist(userId: string): void {
    const ch = channels.get(userId)
    if (ch) broadcast(ch, { t: 'watchlist', at: Date.now() })
  },

  /** Shortcuts changed off the website (phone page, voice, a once-only one switching itself off): refetch. */
  publishShortcuts(userId: string): void {
    const ch = channels.get(userId)
    if (ch) broadcast(ch, { t: 'shortcuts', at: Date.now() })
  },

  /** Alerts were muted or unmuted somewhere: the website's mute control follows. */
  publishPrefs(userId: string, mutedUntil: number | null): void {
    const ch = channels.get(userId)
    if (ch) broadcast(ch, { t: 'prefs', mutedUntil })
  },

  hasMirrors(userId: string): boolean {
    return (channels.get(userId)?.mirrors.size ?? 0) > 0
  },

  addMirror(userId: string, ws: WSContext): void {
    const ch = channel(userId)
    ch.mirrors.add(ws)
    send(ws, { t: 'presence', glasses: ch.glasses > 0 ? 'online' : 'offline', at: Date.now() })
    if (ch.lastView) send(ws, { t: 'view', view: ch.lastView, at: ch.lastViewAt })
    if (ch.lastSummary) send(ws, { t: 'summary', summary: ch.lastSummary })
    if (ch.lastPortfolio) send(ws, { t: 'portfolio', portfolio: ch.lastPortfolio })
    if (ch.lastDeck) send(ws, { t: 'deck', cards: ch.lastDeck, at: Date.now() })
    if (ch.lastTicker) send(ws, { t: 'ticker', ticker: ch.lastTicker })
  },

  removeMirror(userId: string, ws: WSContext): void {
    channels.get(userId)?.mirrors.delete(ws)
  },
}
