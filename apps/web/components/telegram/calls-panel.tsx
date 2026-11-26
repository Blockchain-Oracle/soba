'use client'

import { type CallDto, modeTagFor, VENUES, type VenueId } from '@soba/core'
import { ExternalLink, Forward } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { ago, coinPrice } from '@/lib/format'
import { useCalls, useIgnoreCall } from '@/lib/queries'
import { cn } from '@/lib/utils'

/** Hyperliquid's coin icons (the same source as the prices). */
const coinLogo = (symbol: string) => `https://app.hyperliquid.xyz/coins/${encodeURIComponent(symbol)}.svg`

function CoinThumb({ symbol }: { symbol: string }) {
  const [broken, setBroken] = useState(false)
  if (broken) {
    return (
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-sm bg-control text-sm font-bold text-muted-ink"
      >
        {symbol.slice(0, 1)}
      </span>
    )
  }
  return (
    // biome-ignore lint/performance/noImgElement: tiny remote coin icons; nothing to optimise
    <img
      src={coinLogo(symbol)}
      alt=""
      width={36}
      height={36}
      loading="lazy"
      onError={() => setBroken(true)}
      className="size-9 shrink-0 rounded-sm bg-control object-cover"
    />
  )
}

const price = (n: number | null) => (n === null ? null : coinPrice(n))

function ticketLine(call: CallDto): string {
  const t = call.ticket
  const entry =
    t.entryLow === null || t.entryHigh === null
      ? 'entry at market'
      : t.entryLow === t.entryHigh
        ? `entry ${price(t.entryLow)}`
        : `entry ${price(t.entryLow)}–${price(t.entryHigh)}`
  return [
    entry,
    t.stop !== null ? `stop ${price(t.stop)}` : null,
    t.targets.length ? `targets ${t.targets.map(price).join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function statusChip(call: CallDto): { text: string; tone: 'action' | 'neutral' | 'muted' } {
  switch (call.status) {
    case 'armed':
      return { text: 'On your glasses', tone: 'action' }
    case 'copied': {
      if (!call.copy) return { text: 'Copied', tone: 'neutral' }
      const venue = VENUES[call.copy.venue as VenueId]
      const where = `${venue.name} ${modeTagFor(call.copy.venue as VenueId, call.copy.mode)}`
      return { text: `Copied on ${where}`, tone: 'neutral' }
    }
    case 'ignored':
      return { text: 'Ignored', tone: 'muted' }
    case 'expired':
      return { text: 'Not copied', tone: 'muted' }
  }
}

function outcomeChip(call: CallDto): { text: string; tone: 'up' | 'down' | 'muted' } | null {
  switch (call.outcome) {
    case 'tp1':
      return { text: 'First target hit', tone: 'up' }
    case 'stop':
      return { text: 'Stop hit first', tone: 'down' }
    case 'open':
      return { text: 'Playing out', tone: 'muted' }
    case 'expired':
      return { text: 'No result in 7 days', tone: 'muted' }
    case 'untracked':
      return null
  }
}

/** Recent calls: what arrived, from whom, what you did, and how it played out. */
export function CallsPanel({ bot }: { bot: string | null }) {
  const calls = useCalls()
  const ignore = useIgnoreCall()
  const list = calls.data?.calls ?? []

  return (
    <section aria-labelledby="calls" className="rounded-lg bg-surface shadow-sm p-5 sm:p-6">
      <h2 id="calls" className="text-lg font-bold text-ink">
        Calls
      </h2>
      {calls.isPending ? (
        <Loading label="Loading calls" className="mt-4 flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 rounded-md" />
          ))}
        </Loading>
      ) : list.length === 0 ? (
        <EmptyState
          icon={Forward}
          compact
          title="No calls yet"
          body={`Forward a trading call to ${bot ? `@${bot}` : 'the bot'} in Telegram. It shows up here and on your glasses within seconds.`}
        />
      ) : (
        <ul className="mt-2 divide-y divide-rule">
          {list.map((call) => {
            const status = statusChip(call)
            const outcome = outcomeChip(call)
            const t = call.ticket
            return (
              <li key={call.id} className="flex flex-col gap-2 py-3.5">
                <div className="flex items-start gap-3">
                  <CoinThumb symbol={t.symbol} />
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-ink">
                      {t.symbol} <span className={t.side === 'long' ? 'text-up' : 'text-down'}>{t.side}</span>
                      {t.leverage ? ` ${t.leverage}x` : ''}
                    </p>
                    <p className="num truncate text-sm text-muted-ink">{ticketLine(call)}</p>
                    <p className="text-xs text-muted-ink">
                      {call.source.url ? (
                        <a
                          href={call.source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="touch-target inline-flex items-center gap-1 hover:text-ink"
                        >
                          {call.source.title} <ExternalLink aria-hidden className="size-3" />
                          <span className="sr-only">(opens in a new tab)</span>
                        </a>
                      ) : (
                        call.source.title
                      )}
                      {` · ${ago(call.receivedAt)}`}
                      {call.priceAtCall !== null ? ` · price then ${price(call.priceAtCall)}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:pl-12">
                  <span
                    className={cn(
                      'inline-flex h-7 items-center rounded-sm px-2.5 text-xs font-medium',
                      status.tone === 'action' && 'bg-accent-soft text-accent-ink',
                      status.tone === 'neutral' && 'bg-control text-ink',
                      status.tone === 'muted' && 'bg-control text-muted-ink',
                    )}
                  >
                    {status.text}
                  </span>
                  {outcome && (
                    <span
                      className={cn(
                        'inline-flex h-7 items-center rounded-sm px-2.5 text-xs font-medium',
                        outcome.tone === 'up' && 'bg-up-soft text-up',
                        outcome.tone === 'down' && 'bg-down-soft text-down',
                        outcome.tone === 'muted' && 'bg-control text-muted-ink',
                      )}
                    >
                      {outcome.text}
                    </span>
                  )}
                  {call.status === 'armed' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => ignore.mutate(call.id)}
                      disabled={ignore.isPending}
                      className="ml-auto h-7 px-2.5 text-muted-ink"
                    >
                      Ignore<span className="sr-only"> the {t.symbol} call</span>
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Each caller's record (T5): how often the first target came before the stop. */
export function Scorecards() {
  const calls = useCalls()
  const cards = calls.data?.scorecards ?? []
  if (calls.isPending || cards.length === 0) return null
  return (
    <section aria-labelledby="scorecards" className="rounded-lg bg-surface shadow-sm p-5 sm:p-6">
      <h2 id="scorecards" className="text-lg font-bold text-ink">
        Callers
      </h2>
      <p className="text-support mt-1 text-muted-ink">
        From the calls you got: did the price reach the first target before the stop?
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-md">
          <thead>
            <tr className="text-xs text-muted-ink">
              <th scope="col" className="py-2 pr-3 font-medium">
                Caller
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Calls
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Target first
              </th>
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Stop first
              </th>
              <th scope="col" className="py-2 pl-2 text-right font-medium">
                Hit rate
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {cards.map((card) => (
              <tr key={card.sourceId}>
                <th scope="row" className="max-w-[200px] truncate py-2.5 pr-3 font-medium text-ink">
                  {card.url ? (
                    <a href={card.url} target="_blank" rel="noreferrer" className="hover:underline">
                      {card.title}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ) : (
                    card.title
                  )}
                </th>
                <td className="num px-2 py-2.5 text-right text-body">{card.calls}</td>
                <td className="num px-2 py-2.5 text-right text-up">{card.hits}</td>
                <td className="num px-2 py-2.5 text-right text-down">{card.stops}</td>
                <td className="num py-2.5 pl-2 text-right font-semibold text-ink">
                  {card.hitRate === null ? (
                    <span className="font-normal text-muted-ink">
                      {card.open ? `${card.open} playing out` : '—'}
                    </span>
                  ) : (
                    `${Math.round(card.hitRate * 100)}%`
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
