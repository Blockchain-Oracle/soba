import type { Mode } from '@soba/core'
import type { Ticker } from 'ccxt'
import { type CexVenue, publicClient } from './exchange'

type Listener = (ccxtSymbol: string, markPrice: number) => void

const MAX_BACKOFF_MS = 30_000

/**
 * Live mark prices for one exchange + mode, shared by every user who holds a
 * position there: one public WebSocket subscription per market, fanned out.
 * Account streams only push when the account changes, so this is what keeps
 * PnL and liquidation distance moving between trades.
 */
class MarkFeed {
  private readonly listeners = new Map<string, Set<Listener>>()
  private readonly latest = new Map<string, number>()
  private running = false

  constructor(
    private readonly venue: CexVenue,
    private readonly mode: Mode,
  ) {}

  price(ccxtSymbol: string): number | undefined {
    return this.latest.get(ccxtSymbol)
  }

  /** Follow these markets; returns an unsubscribe function. */
  follow(ccxtSymbols: string[], listener: Listener): () => void {
    for (const symbol of ccxtSymbols) {
      let set = this.listeners.get(symbol)
      if (!set) {
        set = new Set()
        this.listeners.set(symbol, set)
      }
      set.add(listener)
    }
    if (!this.running && this.listeners.size > 0) void this.run()
    return () => {
      for (const symbol of ccxtSymbols) {
        const set = this.listeners.get(symbol)
        set?.delete(listener)
        if (set?.size === 0) this.listeners.delete(symbol)
      }
    }
  }

  private async run(): Promise<void> {
    this.running = true
    const exchange = publicClient(this.venue, this.mode)
    let backoff = 1_000
    while (this.listeners.size > 0) {
      const symbols = [...this.listeners.keys()]
      try {
        // Bybit's ticker stream carries the mark price; Binance and OKX have a mark-price channel.
        const tickers =
          this.venue === 'bybit'
            ? await exchange.watchTickers(symbols)
            : await exchange.watchMarkPrices(symbols)
        backoff = 1_000
        for (const ticker of Object.values(tickers) as Ticker[]) {
          const mark = ticker.markPrice ?? ticker.last
          if (!ticker.symbol || !mark) continue
          this.latest.set(ticker.symbol, mark)
          for (const listener of this.listeners.get(ticker.symbol) ?? []) listener(ticker.symbol, mark)
        }
      } catch (error) {
        console.warn(`[marks] ${this.venue}/${this.mode}: ${String(error).slice(0, 120)}`)
        await new Promise((resolve) => setTimeout(resolve, backoff))
        backoff = Math.min(backoff * 2, MAX_BACKOFF_MS)
      }
    }
    this.running = false
  }
}

const feeds = new Map<string, MarkFeed>()

export function markFeed(venue: CexVenue, mode: Mode): MarkFeed {
  const key = `${venue}:${mode}`
  let feed = feeds.get(key)
  if (!feed) {
    feed = new MarkFeed(venue, mode)
    feeds.set(key, feed)
  }
  return feed
}
