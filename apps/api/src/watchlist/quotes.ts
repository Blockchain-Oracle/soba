import type { WatchItem, WatchQuote } from '@soba/core'
import { coins } from '../market/coins'
import { type MarketInfo, marketInfo } from '../market/markets'
import { odds } from '../venues/polymarket/odds'

/**
 * Prices for watched items: coins from the shared Hyperliquid feed, market odds
 * from the shared Polymarket socket (Gamma's last price until it answers), and
 * each market's 24-hour change from Gamma.
 */

export function quoteFor(item: WatchItem, infos: Map<string, MarketInfo>): WatchQuote {
  if (item.kind === 'coin') return { itemId: item.id, ...coins.quote(item.symbol) }
  const info = infos.get(item.tokenId)
  return {
    itemId: item.id,
    price: odds.latest(item.tokenId) ?? info?.price ?? null,
    change24h: info?.change24h ?? null,
    closed: info?.closed ?? false,
  }
}

/** A one-off read (the website): fresh prices whether or not a live stream is open. */
export async function readQuotes(items: WatchItem[]): Promise<WatchQuote[]> {
  const tokenIds = items.flatMap((i) => (i.kind === 'market' ? [i.tokenId] : []))
  const [infos] = await Promise.all([
    tokenIds.length ? marketInfo(tokenIds) : Promise.resolve(new Map<string, MarketInfo>()),
    items.some((i) => i.kind === 'coin') ? coins.ready().catch(() => {}) : null,
  ])
  return items.map((item) => quoteFor(item, infos))
}
