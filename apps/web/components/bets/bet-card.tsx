'use client'

import type { BetEvent, BetMarket } from '@soba/core'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { compactMoney } from '@/lib/format'
import { betRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { buyPrice, cents, chance, endsLabel, isYesNo, marketName } from './bet-format'
import { BetImage } from './bet-image'

/** How many of a many-outcome event's markets a card lists (the likeliest first). */
const CARD_ROWS = 3

/** The two buy buttons: each opens the event with that outcome picked in the ticket. */
function BuyPair({ event, market, compact }: { event: BetEvent; market: BetMarket; compact?: boolean }) {
  const [a, b] = market.outcomes
  if (!a || !b) return null
  const yesNo = isYesNo(market)
  const pill = (o: typeof a, tone: 'up' | 'down') => (
    <Link
      href={betRoute(event.slug, o.tokenId)}
      aria-label={`Buy ${o.name} on ${marketName(event, market)} at ${cents(buyPrice(o))}`}
      className={cn(
        'num flex min-w-0 items-center justify-center gap-1 rounded-md font-medium transition-colors',
        compact ? 'h-7 px-2 text-xs' : 'h-9 px-3 text-sm',
        tone === 'up' ? 'bg-up-soft text-up hover:bg-up/15' : 'bg-down-soft text-down hover:bg-down/15',
        !market.acceptingOrders && 'pointer-events-none opacity-50',
      )}
    >
      <span className="truncate">{yesNo ? o.name : o.name.split(' ').slice(-1)[0]}</span>
      {/* In a list row the chance is beside it: the pill names the side only. */}
      {!compact && <span className="shrink-0 opacity-80">{cents(buyPrice(o))}</span>}
    </Link>
  )
  return (
    <div className={cn('grid shrink-0 grid-cols-2 gap-1.5', compact ? 'w-[112px]' : 'w-full')}>
      {pill(a, 'up')}
      {pill(b, 'down')}
    </div>
  )
}

/**
 * One event as a card (Polymarket's grid): its picture and question, then
 * either the chance of Yes with Buy Yes / Buy No, or for many outcomes the
 * likeliest few, each with its chance and its own pair. Volume and the end
 * date sit at the foot. The title opens the event's page.
 */
export function BetCard({ event }: { event: BetEvent }) {
  const single = event.markets.length === 1 ? event.markets[0]! : null
  const ends = endsLabel(
    event.endsAt,
    event.markets.some((m) => m.acceptingOrders),
  )
  return (
    <Card as="article" className="flex h-full flex-col gap-3.5 transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <BetImage src={event.image} />
        <Link
          href={betRoute(event.slug)}
          className="line-clamp-2 min-w-0 flex-1 text-md leading-snug font-semibold text-ink hover:text-accent-ink"
        >
          {event.title}
        </Link>
        {single && isYesNo(single) && (
          <span className="flex shrink-0 flex-col items-end">
            <span className="num text-lg leading-none font-semibold text-ink">
              {chance(single.outcomes[0]!.price)}
            </span>
            <span className="text-2xs text-muted-ink">chance</span>
          </span>
        )}
      </div>

      {single ? (
        <div className="mt-auto">
          <BuyPair event={event} market={single} />
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {event.markets.slice(0, CARD_ROWS).map((m) => (
            <li key={m.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-body">{marketName(event, m)}</span>
              <span className="num w-10 shrink-0 text-right text-sm font-semibold text-ink">
                {chance(m.outcomes[0]?.price ?? Number.NaN)}
              </span>
              <BuyPair event={event} market={m} compact />
            </li>
          ))}
          {event.markets.length > CARD_ROWS && (
            <li>
              <Link
                href={betRoute(event.slug)}
                className="text-xs font-medium text-accent-ink hover:underline"
              >
                +{event.markets.length - CARD_ROWS} more
              </Link>
            </li>
          )}
        </ul>
      )}

      <p className="num mt-auto flex items-center gap-1.5 border-t border-hairline pt-3 text-xs text-muted-ink">
        <span>{compactMoney(event.volume24hUsd)} today</span>
        {ends && (
          <>
            <span aria-hidden>·</span>
            <span>{ends}</span>
          </>
        )}
      </p>
    </Card>
  )
}
