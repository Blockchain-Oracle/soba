import type { GlassView, MirrorMessage, SessionSummary } from '@soba/core'
import type { WSContext } from 'hono/ws'

/**
 * Per-user fan-out between the glasses and the website mirror. The glasses
 * report what the lens shows; every open mirror for that user receives it.
 * In-process (one API instance); swap for Postgres LISTEN/NOTIFY or Redis
 * pub/sub if the API ever runs as several processes.
 */
interface UserChannel {
  mirrors: Set<WSContext>
  glasses: number
  lastView: GlassView | null
  lastViewAt: number
  lastSummary: SessionSummary | null
}

const channels = new Map<string, UserChannel>()

function channel(userId: string): UserChannel {
  let ch = channels.get(userId)
  if (!ch) {
    ch = { mirrors: new Set(), glasses: 0, lastView: null, lastViewAt: 0, lastSummary: null }
    channels.set(userId, ch)
  }
  return ch
}

function send(ws: WSContext, message: MirrorMessage): void {
  ws.send(JSON.stringify(message))
}

function broadcast(ch: UserChannel, message: MirrorMessage): void {
  for (const ws of ch.mirrors) send(ws, message)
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

  addMirror(userId: string, ws: WSContext): void {
    const ch = channel(userId)
    ch.mirrors.add(ws)
    send(ws, { t: 'presence', glasses: ch.glasses > 0 ? 'online' : 'offline', at: Date.now() })
    if (ch.lastView) send(ws, { t: 'view', view: ch.lastView, at: ch.lastViewAt })
    if (ch.lastSummary) send(ws, { t: 'summary', summary: ch.lastSummary })
  },

  removeMirror(userId: string, ws: WSContext): void {
    channels.get(userId)?.mirrors.delete(ws)
  },
}
