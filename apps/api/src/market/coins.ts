import { type ISubscription, SubscriptionClient, WebSocketTransport } from '@nktkas/hyperliquid'
import { info } from '../venues/hyperliquid/clients'

/**
 * Coin prices for watchlists: Hyperliquid mainnet mids. One shared WebSocket
 * (`allMids`, every coin in one message) for the whole server, open only while
 * someone's watchlist is live. The coin list and yesterday's prices (for the
 * 24-hour change) come from one REST read a minute.
 */

/** The coin list and yesterday's prices change slowly. */
const META_MS = 60_000
/** A one-off read (the website) without a live stream takes REST mids at most this old. */
const REST_MIDS_MS = 2_000
/** Search results shown at once. */
const SEARCH_LIMIT = 8

type Listener = () => void

class CoinFeed {
  private readonly mids = new Map<string, number>()
  private midsAt = 0
  private readonly prevDay = new Map<string, number>()
  private universe: string[] = []
  private metaAt = 0
  private metaLoad: Promise<void> | null = null
  private readonly listeners = new Set<Listener>()
  private transport: WebSocketTransport | null = null
  private subscription: Promise<ISubscription> | null = null

  /** Called on every price update while subscribed. Returns the unsubscribe. */
  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    this.open()
    void this.loadMeta().catch(() => {})
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) this.close()
    }
  }

  private open(): void {
    if (this.subscription) return
    this.transport = new WebSocketTransport({ isTestnet: false })
    const client = new SubscriptionClient({ transport: this.transport })
    this.subscription = client.allMids((event) => {
      for (const [symbol, raw] of Object.entries(event.mids)) {
        const price = Number(raw)
        if (Number.isFinite(price)) this.mids.set(symbol, price)
      }
      this.midsAt = Date.now()
      if (Date.now() - this.metaAt > META_MS) void this.loadMeta().catch(() => {})
      for (const listener of this.listeners) listener()
    })
    // A failed subscribe is retried by the next subscriber; reads fall back to REST meanwhile.
    this.subscription.catch(() => this.close())
  }

  private close(): void {
    const subscription = this.subscription
    this.subscription = null
    void subscription?.then((s) => s.unsubscribe()).catch(() => {})
    this.transport?.close()
    this.transport = null
  }

  /** The coin list (no delisted coins), yesterday's prices and current mids, at most once a minute. */
  private loadMeta(): Promise<void> {
    if (Date.now() - this.metaAt < META_MS) return Promise.resolve()
    this.metaLoad ??= info.live
      .metaAndAssetCtxs()
      .then(([meta, ctxs]) => {
        const listed: string[] = []
        meta.universe.forEach((asset, i) => {
          const ctx = ctxs[i]
          if (asset.isDelisted || !ctx) return
          listed.push(asset.name)
          const prev = Number(ctx.prevDayPx)
          if (prev > 0) this.prevDay.set(asset.name, prev)
          // The stream is fresher; only fill in when it isn't running.
          const mid = Number(ctx.midPx ?? ctx.markPx)
          if (!this.subscription && Number.isFinite(mid)) this.mids.set(asset.name, mid)
        })
        this.universe = listed
        this.metaAt = Date.now()
        if (!this.subscription) this.midsAt = Date.now()
      })
      .finally(() => {
        this.metaLoad = null
      })
    return this.metaLoad
  }

  /**
   * Make the prices fresh for a one-off read (the website, a spoken "what's SOL
   * at"). A live stream keeps `midsAt` fresh; one that has just opened, or gone
   * quiet, has nothing yet, so REST fills in.
   */
  async ready(): Promise<void> {
    await this.loadMeta()
    if (Date.now() - this.midsAt < REST_MIDS_MS) return
    const all = await info.live.allMids()
    for (const [symbol, raw] of Object.entries(all)) {
      const price = Number(raw)
      if (Number.isFinite(price)) this.mids.set(symbol, price)
    }
    this.midsAt = Date.now()
  }

  quote(symbol: string): { price: number | null; change24h: number | null } {
    const price = this.mids.get(symbol) ?? null
    const prev = this.prevDay.get(symbol)
    return { price, change24h: price !== null && prev ? (price - prev) / prev : null }
  }

  async isListed(symbol: string): Promise<boolean> {
    await this.loadMeta()
    return this.universe.includes(symbol)
  }

  /** Coins whose symbol matches: exact first, then prefix, then anywhere. */
  async search(query: string): Promise<{ symbol: string; price: number | null }[]> {
    await this.ready()
    const q = query.trim().toUpperCase()
    if (!q) return []
    const rank = (symbol: string) => (symbol === q ? 0 : symbol.startsWith(q) ? 1 : 2)
    return this.universe
      .filter((symbol) => symbol.includes(q))
      .sort((a, b) => rank(a) - rank(b) || a.length - b.length)
      .slice(0, SEARCH_LIMIT)
      .map((symbol) => ({ symbol, price: this.quote(symbol).price }))
  }
}

export const coins = new CoinFeed()
