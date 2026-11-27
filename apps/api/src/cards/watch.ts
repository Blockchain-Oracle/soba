import {
  type Card,
  type CardAction,
  type CardEntry,
  GLYPH,
  type Mode,
  type WatchItem,
  type WatchQuote,
} from '@soba/core'
import { formatCents, signedCents } from '@soba/glass-format'
import { formatUsdPrice, signedPct } from './numbers'
import { endsLabel } from './predictions'
import { shortQuestion } from './rows'

/**
 * The watchlist on the glasses (`20-lens.md`, "Watchlist"): one list where a
 * coin's row opens New trade for it, on whichever connected app trades it,
 * and a bet's row opens its card. Market prices are the same in Real and
 * Practice.
 */

function armed(item: WatchItem): string | null {
  const next = item.alerts.find((a) => a.firedAt === null)
  if (!next) return null
  // The line as the user typed it, not rounded like a live price.
  const value =
    item.kind === 'coin'
      ? next.value.toLocaleString('en-US', { maximumFractionDigits: 8 })
      : formatCents(next.value)
  return `alert ${next.direction} ${value}`
}

/**
 * A watched market's card: its odds, today's move, the question and when it
 * ends, with Bet Yes / Bet No when a Polymarket account here can bet.
 */
export function betWatchCards(
  items: WatchItem[],
  quotes: Map<string, WatchQuote>,
  now = Date.now(),
  betActions: (item: Extract<WatchItem, { kind: 'market' }>) => CardAction[] = () => [],
): Card[] {
  const cards: Card[] = []
  for (const item of items) {
    if (item.kind !== 'market') continue
    const quote = quotes.get(item.id)
    const head =
      quote?.closed === true
        ? `${item.outcome} ${GLYPH.dot} market closed`
        : quote?.price === null || quote?.price === undefined
          ? `${item.outcome} —`
          : `${item.outcome} ${formatCents(quote.price)}${
              quote.change24h ? `  ${signedCents(quote.change24h)} today` : ''
            }`
    const foot = [endsLabel(item.endsAt, now), armed(item)].filter(Boolean).join(` ${GLYPH.dot} `)
    cards.push({
      id: `watch:m:${item.tokenId}`,
      kind: 'watch',
      title: 'Polymarket',
      asOf: now,
      body: [
        { text: head, tone: 'bright' },
        { text: item.title, tone: 'normal' },
        ...(foot ? [{ text: foot, tone: 'dim' as const }] : []),
      ],
      actions: quote?.closed === true ? [] : betActions(item),
    })
  }
  return cards
}

/**
 * The Watchlist as one list: each watched coin ("BTC · $63,050 · +2.1%"),
 * each watched bet, then the market cards (trending, a held coin's day).
 * A coin opens its New trade on the apps that list it (`picks`), or says no
 * app here trades it.
 */
export function watchlistCard(input: {
  items: WatchItem[]
  quotes: Map<string, WatchQuote>
  /** Each coin's New trade cards, across the apps that can open it. */
  picks: (symbol: string) => string[]
  /** More cards to list after the watched ones (trending, market context). */
  more: Card[]
  mode: Mode
  now?: number
}): Card {
  const entries: CardEntry[] = []
  for (const item of input.items) {
    if (item.kind === 'coin') {
      const symbol = item.symbol.toUpperCase()
      const quote = input.quotes.get(item.id)
      const price = quote?.price == null ? '—' : `$${formatUsdPrice(quote.price)}`
      const change = quote?.change24h == null ? null : signedPct(quote.change24h * 100)
      const ids = input.picks(symbol)
      entries.push({
        id: `watch:coin:${symbol}`,
        text: [symbol, price, change].filter(Boolean).join(` ${GLYPH.dot} `),
        go: ids.length
          ? { to: 'pick', title: symbol, ids }
          : {
              to: 'say',
              title: symbol,
              lines: [`No app here trades ${symbol}`, 'Connect one on the website'],
            },
      })
    } else {
      const quote = input.quotes.get(item.id)
      const odds = quote?.price == null ? '' : ` ${formatCents(quote.price)}`
      entries.push({
        id: `watch:m:${item.tokenId}`,
        text: `${item.outcome}${odds} ${GLYPH.dot} ${shortQuestion(item.title, 24)}`,
        go: { to: 'card', id: `watch:m:${item.tokenId}` },
      })
    }
  }
  for (const card of input.more)
    entries.push({ id: card.id, text: card.title, go: { to: 'card', id: card.id } })
  return {
    id: 'watchlist',
    kind: 'watch',
    title: 'Watchlist',
    mode: input.mode,
    asOf: input.now ?? Date.now(),
    body: [
      { text: entries.length ? `${entries.length} watched` : 'Nothing watched yet', tone: 'bright' },
      { text: 'Add coins and bets on the website', tone: 'dim' },
    ],
    entries,
    actions: [],
  }
}
