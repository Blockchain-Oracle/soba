'use client'

import { ALERTS, type PriceAlert, type WatchCandidate, type WatchItem, type WatchQuote } from '@soba/core'
import { formatCents, signedCents } from '@soba/glass-format'
import { Bell, BellRing, Check, ExternalLink, Plus, Search, X } from 'lucide-react'
import { type FormEvent, useEffect, useId, useState } from 'react'
import { StarterCoins } from '@/components/overview/get-started'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { friendlyError } from '@/lib/api'
import { clock, coinPrice, signedPercent } from '@/lib/format'
import {
  useAddPriceAlert,
  useAddWatch,
  useRearmPriceAlert,
  useRemovePriceAlert,
  useRemoveWatch,
  useWatchlist,
  useWatchSearch,
} from '@/lib/queries'
import { useFocusOnMount } from '@/lib/use-focus-on-mount'
import { cn } from '@/lib/utils'

/** Wait this long after typing stops before searching. */
const SEARCH_DEBOUNCE_MS = 250
/** Hyperliquid's own coin icons (the same source as the prices). */
const coinLogo = (symbol: string) => `https://app.hyperliquid.xyz/coins/${encodeURIComponent(symbol)}.svg`

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

/** A coin or market picture; a lettered tile when the venue has none. */
function Thumb({ src, name }: { src: string | null; name: string }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    return (
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-sm bg-control text-sm font-bold text-muted-ink"
      >
        {name.slice(0, 1)}
      </span>
    )
  }
  return (
    // biome-ignore lint/performance/noImgElement: tiny remote icons from the venue; nothing to optimise
    <img
      src={src}
      alt=""
      width={36}
      height={36}
      loading="lazy"
      onError={() => setBroken(true)}
      className="size-9 shrink-0 rounded-sm bg-control object-cover"
    />
  )
}

function priceText(item: WatchItem, value: number, exact = false): string {
  return item.kind === 'coin' ? coinPrice(value, exact) : formatCents(value)
}

/** The watchlist: what the glasses show as watch cards, with one-time price alerts. */
export function Watchlist() {
  const watchlist = useWatchlist()
  const items = watchlist.data?.items ?? []
  const quotes = new Map((watchlist.data?.quotes ?? []).map((q) => [q.itemId, q]))
  const full = items.length >= ALERTS.maxWatchItems

  return (
    <Card aria-label="Your watchlist">
      <AddToWatchlist watched={items} full={full} />

      {watchlist.isPending ? (
        <Loading label="Loading your watchlist" className="mt-4 flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </Loading>
      ) : watchlist.isError ? (
        <InlineAlert tone="error" className="mt-4">
          {friendlyError(watchlist.error, 'Your watchlist didn’t load. Refresh to try again.')}
        </InlineAlert>
      ) : items.length === 0 ? (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-sm text-muted-ink">Start with one: your glasses tell you when it moves.</p>
          <StarterCoins />
        </div>
      ) : (
        <>
          <ul className="mt-2 divide-y divide-hairline">
            {items.map((item) => (
              <WatchRow key={item.id} item={item} quote={quotes.get(item.id)} />
            ))}
          </ul>
          <p className="num mt-3 text-xs text-muted-ink">
            {items.length} of {ALERTS.maxWatchItems}
          </p>
        </>
      )}
    </Card>
  )
}

function AddToWatchlist({ watched, full }: { watched: WatchItem[]; full: boolean }) {
  const [query, setQuery] = useState('')
  const settled = useDebounced(query, SEARCH_DEBOUNCE_MS)
  const search = useWatchSearch(settled)
  const add = useAddWatch()
  const [error, setError] = useState<string | null>(null)
  const hintId = useId()
  const resultsId = useId()
  const searching = query.trim().length >= 2
  const results = search.data ?? []

  const isWatched = (c: WatchCandidate) =>
    watched.some((i) =>
      c.kind === 'coin'
        ? i.kind === 'coin' && i.symbol === c.symbol
        : i.kind === 'market' && i.tokenId === c.tokenId,
    )

  const pick = (c: WatchCandidate) => {
    setError(null)
    add.mutate(
      c.kind === 'coin' ? { kind: 'coin', symbol: c.symbol } : { kind: 'market', tokenId: c.tokenId },
      {
        onSuccess: () => setQuery(''),
        onError: (err) => setError(friendlyError(err, 'Couldn’t add that. Try again.')),
      },
    )
  }

  return (
    <div className="mt-4">
      <label htmlFor="watch-search" className="sr-only">
        Add a coin or a market
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-ink"
          aria-hidden
        />
        <Input
          id="watch-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={full ? 'Your watchlist is full' : 'Add a coin or market: BTC, HYPE, Fed rate cut'}
          disabled={full}
          autoComplete="off"
          aria-describedby={hintId}
          aria-controls={searching ? resultsId : undefined}
          className="pl-9 font-sans"
        />
      </div>
      <p id={hintId} className="sr-only">
        Results appear below as you type.
      </p>
      {error && (
        <InlineAlert tone="error" className="mt-2">
          {error}
        </InlineAlert>
      )}
      {searching && (
        <div id={resultsId} className="mt-2 rounded-md p-1 shadow-[inset_0_0_0_1px_var(--soba-rule)]">
          {results.length === 0 ? (
            <p role="status" className="px-3 py-3 text-md text-muted-ink">
              {search.isFetching || settled !== query
                ? 'Searching…'
                : `Nothing open matches “${query.trim()}”. Coins go by their symbol, like SOL.`}
            </p>
          ) : (
            <ul aria-label="Search results">
              {results.map((c) => {
                const on = isWatched(c)
                const name = c.kind === 'coin' ? c.symbol : c.title
                return (
                  <li key={c.kind === 'coin' ? `c:${c.symbol}` : `m:${c.tokenId}`}>
                    <button
                      type="button"
                      onClick={() => pick(c)}
                      disabled={on || add.isPending}
                      className="flex w-full items-center gap-3 rounded-sm px-2.5 py-2 text-left hover:bg-control focus-visible:bg-control disabled:opacity-60"
                    >
                      <Thumb src={c.kind === 'coin' ? coinLogo(c.symbol) : c.icon} name={name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-md font-medium text-ink">{name}</span>
                        <span className="block text-xs text-muted-ink">
                          {c.kind === 'coin'
                            ? `Coin · Hyperliquid${c.price !== null ? ` · ${coinPrice(c.price)}` : ''}`
                            : `Polymarket · ${c.outcome}${c.price !== null ? ` ${formatCents(c.price)}` : ''}`}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-accent-ink">
                        {on ? (
                          <>
                            <Check className="size-4" aria-hidden /> Watching
                          </>
                        ) : (
                          <>
                            <Plus className="size-4" aria-hidden /> Add
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function WatchRow({ item, quote }: { item: WatchItem; quote: WatchQuote | undefined }) {
  const remove = useRemoveWatch()
  const [adding, setAdding] = useState(false)
  const name = item.kind === 'coin' ? item.symbol : item.title
  const change = quote?.change24h ?? null
  const canAlert = item.alerts.length < ALERTS.maxRulesPerItem && !quote?.closed

  return (
    <li className="flex flex-col gap-2.5 py-3.5">
      <div className="flex items-center gap-3">
        <Thumb src={item.kind === 'coin' ? coinLogo(item.symbol) : item.icon} name={name} />
        <div className="min-w-0 flex-1">
          {item.kind === 'coin' ? (
            <>
              <p className="text-base font-semibold text-ink">{item.symbol}</p>
              <p className="text-xs text-muted-ink">Hyperliquid price</p>
            </>
          ) : (
            <>
              <p className="line-clamp-2 text-md font-semibold text-ink">{item.title}</p>
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="touch-target inline-flex items-center gap-1 text-xs text-muted-ink hover:text-ink"
              >
                Polymarket <ExternalLink className="size-3" aria-hidden />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </>
          )}
        </div>
        <div className="shrink-0 text-right">
          {quote?.closed ? (
            <p className="text-sm text-muted-ink">Closed</p>
          ) : (
            <>
              <p className="num text-base font-semibold text-ink">
                {quote?.price === null || quote?.price === undefined
                  ? '—'
                  : item.kind === 'coin'
                    ? coinPrice(quote.price)
                    : `${item.outcome} ${formatCents(quote.price)}`}
              </p>
              {change !== null && (
                <p className={cn('num text-xs font-medium', change >= 0 ? 'text-up' : 'text-down')}>
                  {item.kind === 'coin' ? signedPercent(change) : signedCents(change)} today
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:pl-12">
        {item.alerts.map((alert) => (
          <AlertChip key={alert.id} item={item} alert={alert} />
        ))}
        <div className="ml-auto flex items-center gap-1">
          {canAlert && !adding && (
            <Button variant="ghost" size="sm" onClick={() => setAdding(true)} className="h-8 px-2.5">
              <Bell className="size-4" aria-hidden />
              Alert<span className="sr-only"> on {name}</span>
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => remove.mutate(item.id)}
            disabled={remove.isPending}
            className="h-8 px-2.5 text-muted-ink"
          >
            Remove<span className="sr-only"> {name}</span>
          </Button>
        </div>
      </div>

      {adding && <AlertForm item={item} quote={quote} onClose={() => setAdding(false)} />}
    </li>
  )
}

/** One alert: armed (with a bell), or fired (when, and a way to turn it on again). */
function AlertChip({ item, alert }: { item: WatchItem; alert: PriceAlert }) {
  const remove = useRemovePriceAlert()
  const rearm = useRearmPriceAlert()
  const line = priceText(item, alert.value, true)
  const fired = alert.firedAt !== null
  return (
    <span
      className={cn(
        'inline-flex h-8 max-w-full items-center gap-1.5 rounded-sm pr-1 pl-2.5 text-sm font-medium whitespace-nowrap',
        fired ? 'bg-control text-muted-ink' : 'bg-accent-soft text-accent-ink',
      )}
    >
      {fired ? (
        <BellRing className="size-3.5 shrink-0" aria-hidden />
      ) : (
        <Bell className="size-3.5 shrink-0" aria-hidden />
      )}
      <span className="num min-w-0 truncate">
        {fired && alert.firedAt !== null
          ? `Hit ${line} at ${clock(alert.firedAt)}`
          : `${alert.direction === 'above' ? 'Above' : 'Below'} ${line}`}
      </span>
      {fired && (
        <button
          type="button"
          onClick={() => rearm.mutate(alert.id)}
          disabled={rearm.isPending}
          className="touch-target shrink-0 rounded-xs px-1.5 py-0.5 text-accent-ink hover:bg-accent-soft"
        >
          Turn on again
        </button>
      )}
      <button
        type="button"
        onClick={() => remove.mutate(alert.id)}
        disabled={remove.isPending}
        aria-label={`Remove the alert at ${line}`}
        className="touch-target grid size-6 shrink-0 place-items-center rounded-xs hover:bg-surface/70"
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </span>
  )
}

/**
 * Set a line (Perplexity's price-alert pattern): type it, see "now" beside it,
 * and the sentence says which way it fires. It fires once, then waits.
 */
function AlertForm({
  item,
  quote,
  onClose,
}: {
  item: WatchItem
  quote: WatchQuote | undefined
  onClose: () => void
}) {
  const add = useAddPriceAlert()
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const inputId = useId()
  const noteId = useId()
  const ref = useFocusOnMount<HTMLInputElement>()
  const coin = item.kind === 'coin'
  const typed = Number(raw.replace(/[$,¢\s]/g, ''))
  // Coins in dollars; markets in cents on screen, a price (0–1) underneath.
  const value = coin ? typed : typed / 100
  const valid = raw.trim() !== '' && Number.isFinite(typed) && typed > 0 && (coin || typed < 100)
  const now = quote?.price ?? null
  const who = coin ? item.symbol : item.outcome
  const sentence =
    valid && now !== null
      ? `Alert once when ${who} ${value >= now ? 'rises above' : 'falls below'} ${priceText(item, value, true)}`
      : `Alert once when ${who} crosses a line`

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!valid) {
      setError(coin ? 'Enter a price, like 100000.' : 'Enter odds in cents, between 1 and 99.')
      return
    }
    setError(null)
    add.mutate(
      { itemId: item.id, value },
      { onSuccess: onClose, onError: (err) => setError(friendlyError(err, 'Couldn’t save that alert.')) },
    )
  }

  return (
    <form onSubmit={submit} className="rounded-md bg-control p-3.5 sm:ml-12">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {coin ? `${item.symbol} price in dollars` : `${item.outcome} odds in cents`}
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <Input
          ref={ref}
          id={inputId}
          inputMode="decimal"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder={now === null ? '' : coin ? String(Math.round(now)) : String(Math.round(now * 100))}
          aria-describedby={noteId}
          aria-invalid={error ? true : undefined}
          className="h-9 w-40 bg-surface"
        />
        <Button type="submit" size="sm" disabled={add.isPending}>
          {add.isPending ? 'Saving…' : 'Save alert'}
        </Button>
        <button type="button" onClick={onClose} className={buttonClasses('ghost', 'sm')}>
          Cancel
        </button>
      </div>
      <p id={noteId} aria-live="polite" className="mt-2 text-sm text-muted-ink">
        {sentence}
        {now !== null && <span className="num"> · now {priceText(item, now)}</span>}
      </p>
      {error && (
        <InlineAlert tone="error" className="mt-1">
          {error}
        </InlineAlert>
      )}
    </form>
  )
}
