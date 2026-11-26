import { type ClientMessage, type ServerMessage, ServerMessageSchema, SOCKET } from '@soba/core'

/**
 * The lens's single connection to the API: the glasses plugin's, and the
 * sandbox's virtual glasses in a browser tab. Reconnects with backoff and
 * heartbeats so a suspended WebView (Android) or a flaky network recovers on
 * its own. Every (re)connect sends `hello` again via `onOpen`.
 */
export interface Socket {
  /** False when the socket is down: the message was not sent (nothing is queued). */
  send(message: ClientMessage): boolean
  /** Mic audio for the spoken command in progress (dropped when not connected). */
  sendBinary(data: Uint8Array): void
  close(): void
}

export function connectSocket(opts: {
  url: string
  onOpen: () => void
  onMessage: (message: ServerMessage) => void
  onState: (state: 'connecting' | 'open' | 'closed') => void
}): Socket {
  let ws: WebSocket | null = null
  let attempt = 0
  let closedByUs = false
  let heartbeat: ReturnType<typeof setInterval> | null = null
  let retry: ReturnType<typeof setTimeout> | null = null

  const open = () => {
    opts.onState('connecting')
    ws = new WebSocket(opts.url)
    ws.onopen = () => {
      attempt = 0
      opts.onState('open')
      opts.onOpen()
      heartbeat = setInterval(() => send({ t: 'ping', at: Date.now() }), SOCKET.heartbeatMs)
    }
    ws.onmessage = (event) => {
      if (typeof event.data !== 'string') return
      try {
        const parsed = ServerMessageSchema.safeParse(JSON.parse(event.data))
        if (parsed.success) opts.onMessage(parsed.data)
      } catch {
        // ignore malformed frames
      }
    }
    ws.onclose = () => {
      if (heartbeat) clearInterval(heartbeat)
      heartbeat = null
      opts.onState('closed')
      if (closedByUs) return
      const delay = Math.min(SOCKET.reconnectMaxMs, SOCKET.reconnectBaseMs * 2 ** attempt)
      attempt += 1
      retry = setTimeout(open, delay)
    }
  }

  /** False when the socket is down: the message was not sent (nothing is queued). */
  const send = (message: ClientMessage): boolean => {
    if (ws?.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify(message))
    return true
  }

  open()

  return {
    send,
    sendBinary(data) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(data)
    },
    close() {
      closedByUs = true
      if (retry) clearTimeout(retry)
      if (heartbeat) clearInterval(heartbeat)
      ws?.close()
    },
  }
}
