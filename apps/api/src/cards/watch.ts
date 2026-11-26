import {
  ALERTS,
  type Card,
  type CardAction,
  type CardLine,
  GLYPH,
  type WatchItem,
  type WatchQuote,
} from '@soba/core'
import { formatCents, signedCents } from '@soba/glass-format'
import { formatUsdPrice, signedPct } from './numbers'
import { endsLabel } from './predictions'

/**
 * The watchlist on the glasses: coins packed two to a line ("BTC 97,120
 * ▲1.2%"), and one card per watched market with its odds, today's move and
 * when it ends. Market prices are the same in Live and Practice, so these
 * cards carry no mode badge.
 */

function coinText(symbol: string, quote: WatchQuote | undefined): string {
  if (!quote || quote.price === null) return `${symbol} —`
  const change = quote.change24h === null ? '' : ` ${signedPct(quote.change24h * 100)}`
  return `${symbol} ${formatUsdPrice(quote.price)}${change}`
}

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

/** Coins on one watchlist card that get Long and Short (a card holds 8 actions). */
const TRADED_COINS_PER_CARD = 4

export function watchCards(
  items: WatchItem[],
  quotes: Map<string, WatchQuote>,
  now = Date.now(),
  /** Long and Short for a coin at this price, when an app here can open trades. */
  openActions: (symbol: string, price: number) => CardAction[] = () => [],
  /** Bet Yes / Bet No on a watched market, when a Polymarket account here can bet. */
  betActions: (item: Extract<WatchItem, { kind: 'market' }>) => CardAction[] = () => [],
): Card[] {
  const cards: Card[] = []
  const coins = items.filter((i): i is Extract<WatchItem, { kind: 'coin' }> => i.kind === 'coin')
  const perCard = ALERTS.coinsPerLine * ALERTS.linesPerCard
  for (let start = 0; start < coins.length; start += perCard) {
    const lines: CardLine[] = []
    const chunk = coins.slice(start, start + perCard)
    for (let i = 0; i < chunk.length; i += ALERTS.coinsPerLine) {
      const pair = chunk.slice(i, i + ALERTS.coinsPerLine).map((c) => coinText(c.symbol, quotes.get(c.id)))
      lines.push({ text: pair.join('   '), tone: i === 0 ? 'bright' : 'normal' })
    }
    const actions = chunk.slice(0, TRADED_COINS_PER_CARD).flatMap((c) => {
      const price = quotes.get(c.id)?.price
      return price ? openActions(c.symbol, price) : []
    })
    cards.push({
      id: `watch:coins:${start / perCard}`,
      kind: 'watch',
      title: 'Watchlist',
      asOf: now,
      body: lines,
      actions: actions.slice(0, 8),
    })
  }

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
