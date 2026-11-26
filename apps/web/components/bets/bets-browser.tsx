'use client'

import { BET_CATEGORIES, BET_VIEWS, type BetCategory, type BetView } from '@soba/core'
import { Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { useBets, usePortfolio } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { BetCard } from './bet-card'
import { ClaimBanner } from './claim-lazy'
import { claimable } from './use-claim'

const VIEW_LABEL: Record<BetView, string> = { trending: 'Trending', ending: 'Ending soon', new: 'New' }
/** Typing settles this long before the search goes to Polymarket. */
const SEARCH_SETTLE_MS = 300

/** Won bets across every Polymarket login: the banner (and its wallet kit) loads only when there are some. */
function WonBets() {
  const portfolio = usePortfolio('me')
  const won = useMemo(
    () => claimable((portfolio.data?.connections ?? []).flatMap((c) => c.predictions)),
    [portfolio.data],
  )
  return won.positions.length ? <ClaimBanner positions={won.positions} /> : null
}

/**
 * Polymarket's open events for everyone (plan R4-4): Trending, Ending soon or
 * New, narrowed by a category or a search. Each card buys Yes or No straight
 * from the event's page; won bets wait at the top to be claimed.
 */
export function BetsBrowser() {
  const [view, setView] = useState<BetView>('trending')
  const [category, setCategory] = useState<BetCategory | null>(null)
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), SEARCH_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [typed])
  const bets = useBets(view, category, q)

  return (
    <>
      <WonBets />
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SegmentedControl
            size="sm"
            label="Which bets"
            value={view}
            onChange={(v) => setView(v as BetView)}
            options={BET_VIEWS.map((v) => ({ value: v, label: VIEW_LABEL[v], disabled: Boolean(q) }))}
            className="w-full sm:w-fit"
          />
          <label className="relative block w-full sm:w-72">
            <span className="sr-only">Search bets</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
              aria-hidden
            />
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Search bets"
              autoComplete="off"
              className="h-9 w-full rounded-md bg-surface pr-3 pl-9 text-md text-ink shadow-xs ring-1 ring-hairline ring-inset outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent"
            />
          </label>
        </div>
        <fieldset className="-mx-4 flex min-w-0 gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <legend className="sr-only">Category</legend>
          {[{ slug: null, label: 'All' } as const, ...BET_CATEGORIES].map((c) => {
            const on = category === c.slug
            return (
              <button
                key={c.label}
                type="button"
                aria-pressed={on}
                disabled={Boolean(q)}
                onClick={() => setCategory(c.slug)}
                className={cn(
                  'h-8 shrink-0 rounded-full px-3.5 text-sm font-medium transition-colors disabled:opacity-40',
                  on
                    ? 'bg-ink text-surface'
                    : 'bg-surface text-body ring-1 ring-hairline ring-inset hover:bg-control',
                )}
              >
                {c.label}
              </button>
            )
          })}
        </fieldset>
      </div>

      {bets.isError && !bets.data ? (
        <InlineAlert tone="error">
          Polymarket can’t be reached right now. This comes back by itself.
        </InlineAlert>
      ) : bets.isPending ? (
        <Loading label="Loading bets" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 9 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder cards
            <Skeleton key={i} className="h-[184px] rounded-lg" />
          ))}
        </Loading>
      ) : bets.data.length === 0 ? (
        <EmptyState
          icon={Search}
          title={q ? `No open bet matches “${q}”` : 'Nothing open here right now'}
          body={q ? 'Try fewer words, like “Fed” or “Bitcoin”.' : 'Pick another category.'}
        />
      ) : (
        <ul
          aria-label="Bets"
          className={cn(
            'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3',
            bets.isPlaceholderData && 'opacity-60',
          )}
        >
          {bets.data.map((e) => (
            <li key={e.id}>
              <BetCard event={e} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-faint">
        Odds and prices from Polymarket. A share pays $1 if its outcome happens.
      </p>
    </>
  )
}
