/**
 * Live odds for Polymarket outcomes: one shared connection to the public market
 * channel for the whole server. Watches subscribe to the outcome tokens they
 * hold and get the displayed price whenever it changes.
 */

const MARKET_WS = 'wss://ws-subscriptions-clob.polymarket.com/ws/market'
/** Polymarket closes idle sockets; it expects a text PING about every 10 s. */
const PING_MS = 10_000
const RECONNECT_MIN_MS = 1_000
const RECONNECT_MAX_MS = 30_000
/** Polymarket shows the midpoint unless the spread is wider than this; then the last trade. */
const WIDE_SPREAD = 0.1

type PriceListener = (tokenId: string, price: number) => void

interface Quote {
  bid?: number
  ask?: number
  last?: number
  shown?: number
}

/**
 * Polymarket's rule: the midpoint, or the last trade when the spread is wider
 * than 10¢. A "last trade" outside today's bid and ask is stale (the book can
 * report one from long ago, or priced from the other outcome: 2.5¢ on a No
 * bid at 84¢), so then the midpoint is the truer number, as Polymarket's own
 * market data shows.
 */
function displayPrice(q: Quote): number | undefined {
  const { bid, ask, last } = q
  if (bid === undefined || ask === undefined) return last
  const wide = ask - bid > WIDE_SPREAD
  if (wide && last !== undefined && last >= bid && last <= ask) return last
  return (bid + ask) / 2
}

const toNum = (value: unknown): number | undefined => {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : Number.NaN
  return Number.isFinite(n) ? n : undefined
}

class OddsFeed {
  private socket: WebSocket | null = null
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private retryMs = RECONNECT_MIN_MS
  private readonly listeners = new Map<string, Set<PriceListener>>()
  private readonly quotes = new Map<string, Quote>()

  /** Returns the unsubscribe function. Listeners get the current price at once if known. */
  subscribe(tokenIds: string[], listener: PriceListener): () => void {
    const added: string[] = []
    for (const id of new Set(tokenIds)) {
      let set = this.listeners.get(id)
      if (!set) {
        set = new Set()
        this.listeners.set(id, set)
        added.push(id)
      }
      set.add(listener)
      const shown = this.quotes.get(id)?.shown
      if (shown !== undefined) listener(id, shown)
    }
    if (added.length) this.send({ assets_ids: added, operation: 'subscribe' })
    this.ensureOpen()
    return () => {
      const removed: string[] = []
      for (const id of new Set(tokenIds)) {
        const set = this.listeners.get(id)
        if (!set) continue
        set.delete(listener)
        if (set.size === 0) {
          this.listeners.delete(id)
          this.quotes.delete(id)
          removed.push(id)
        }
      }
      if (removed.length) this.send({ assets_ids: removed, operation: 'unsubscribe' })
      if (this.listeners.size === 0) this.close()
    }
  }

  /** The displayed price now, if a subscriber keeps this outcome live. */
  latest(tokenId: string): number | undefined {
    return this.quotes.get(tokenId)?.shown
  }

  private ensureOpen(): void {
    if (this.socket || this.listeners.size === 0) return
    const socket = new WebSocket(MARKET_WS)
    this.socket = socket
    socket.onopen = () => {
      this.retryMs = RECONNECT_MIN_MS
      socket.send(
        JSON.stringify({
          assets_ids: [...this.listeners.keys()],
          type: 'market',
          custom_feature_enabled: true,
        }),
      )
      this.pingTimer = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('PING'), PING_MS)
    }
    socket.onmessage = (event) => {
      const text = typeof event.data === 'string' ? event.data : ''
      if (!text || text === 'PONG') return
      try {
        const parsed: unknown = JSON.parse(text)
        for (const message of Array.isArray(parsed) ? parsed : [parsed]) this.handle(message)
      } catch {
        // Not JSON (a keepalive or notice): nothing to do.
      }
    }
    socket.onclose = () => {
      if (this.pingTimer) clearInterval(this.pingTimer)
      this.pingTimer = null
      this.socket = null
      if (this.listeners.size === 0) return
      setTimeout(() => this.ensureOpen(), this.retryMs)
      this.retryMs = Math.min(this.retryMs * 2, RECONNECT_MAX_MS)
    }
    socket.onerror = () => socket.close()
  }

  private close(): void {
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.pingTimer = null
    const socket = this.socket
    this.socket = null
    socket?.close()
  }

  private send(message: unknown): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message))
  }

  private handle(message: unknown): void {
    if (!message || typeof message !== 'object') return
    const m = message as Record<string, unknown>
    switch (m.event_type) {
      case 'book': {
        const bids = Array.isArray(m.bids) ? m.bids : []
        const asks = Array.isArray(m.asks) ? m.asks : []
        const prices = (levels: unknown[]) =>
          levels
            .map((l) => toNum((l as { price?: unknown }).price))
            .filter((p): p is number => p !== undefined)
        const bidPrices = prices(bids)
        const askPrices = prices(asks)
        this.update(String(m.asset_id), {
          bid: bidPrices.length ? Math.max(...bidPrices) : undefined,
          ask: askPrices.length ? Math.min(...askPrices) : undefined,
          last: toNum(m.last_trade_price),
        })
        break
      }
      case 'price_change': {
        for (const change of Array.isArray(m.price_changes) ? m.price_changes : []) {
          const c = change as Record<string, unknown>
          this.update(String(c.asset_id), { bid: toNum(c.best_bid), ask: toNum(c.best_ask) })
        }
        break
      }
      case 'best_bid_ask':
        this.update(String(m.asset_id), { bid: toNum(m.best_bid), ask: toNum(m.best_ask) })
        break
      case 'last_trade_price':
        this.update(String(m.asset_id), { last: toNum(m.price) })
        break
    }
  }

  private update(tokenId: string, patch: Quote): void {
    const listeners = this.listeners.get(tokenId)
    if (!listeners) return
    const quote = this.quotes.get(tokenId) ?? {}
    for (const [key, value] of Object.entries(patch) as [keyof Quote, number | undefined][]) {
      if (value !== undefined) quote[key] = value
    }
    const shown = displayPrice(quote)
    this.quotes.set(tokenId, quote)
    if (shown === undefined || shown === quote.shown) return
    quote.shown = shown
    for (const listener of listeners) listener(tokenId, shown)
  }
}

export const odds = new OddsFeed()
export { displayPrice }
