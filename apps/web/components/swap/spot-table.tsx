'use client'

import { VENUES } from '@soba/core'
import { ArrowLeftRight, ArrowUpDown, ChevronRight, CircleAlert, Send } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { Money } from '@/components/kit/money'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { ago, splitSummary } from '@/lib/format'
import { useActivity } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { iconOf, nameOf, perpsName, qty, type SwapDirection, type SwapVenue } from './coins'

type View = 'balances' | 'history'

/**
 * Under the chart (Cryven's table): what this login holds on spot, with a
 * Swap on every row that loads it into the card, and its recent swaps and
 * moves. Where the money sits (spot or perps) is the first thing it says.
 */
export function SpotTable({
  venue,
  onPick,
  onMove,
  className,
}: {
  venue: SwapVenue
  onPick: (coin: string, direction: SwapDirection) => void
  onMove: () => void
  className?: string
}) {
  const [view, setView] = useState<View>('balances')
  return (
    <Card className={cn('flex flex-col gap-4', className)}>
      <div className="flex items-center justify-between gap-3">
        <SegmentedControl
          label="Show"
          size="sm"
          options={[
            { value: 'balances', label: 'Balances' },
            { value: 'history', label: 'History' },
          ]}
          value={view}
          onChange={(v) => setView(v as View)}
        />
        {view === 'history' && (
          <Link
            href={`${ROUTES.activity}?kind=swaps`}
            className="flex items-center gap-0.5 text-sm font-medium text-accent-ink hover:underline"
          >
            All in Activity
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      {view === 'balances' ? (
        <Balances venue={venue} onPick={onPick} onMove={onMove} />
      ) : (
        <History connectionId={venue.conn.connectionId} venueName={VENUES[venue.conn.venue].name} />
      )}
    </Card>
  )
}

function Balances({
  venue,
  onPick,
  onMove,
}: {
  venue: SwapVenue
  onPick: (coin: string, d: SwapDirection) => void
  onMove: () => void
}) {
  const { conn, quote, holdings } = venue
  const canMove = conn.capabilities.can.includes('move')
  const here = holdings.reduce((sum, h) => sum + h.valueUsd, 0)
  // A wallet: this network beside the whole wallet. Otherwise: spot (what swaps use) beside perps.
  const pockets = venue.network
    ? [
        { name: venue.network.name, value: here, note: 'Swaps use this' },
        { name: 'All networks', value: conn.valueUsd ?? here, note: VENUES[conn.venue].name },
      ]
    : venue.wallet
      ? [{ name: 'All networks', value: conn.valueUsd ?? here, note: VENUES[conn.venue].name }]
      : [
          { name: 'Spot', value: here, note: 'Swaps use this' },
          ...(canMove ? [{ name: perpsName(conn), value: conn.freeUsd ?? 0, note: 'Free to trade' }] : []),
        ]

  return (
    <div className="flex flex-col gap-3">
      <div className={cn('grid gap-2', pockets.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
        {pockets.map((p) => (
          <div key={p.name} className="flex flex-col gap-0.5 rounded-lg bg-raised px-4 py-3">
            <span className="flex items-center gap-1.5 text-sm text-muted-ink">
              <span
                aria-hidden
                className={cn('size-2 rounded-full', p.note === 'Swaps use this' ? 'bg-accent' : 'bg-status')}
              />
              {p.name}
            </span>
            <span className="num text-xl font-semibold tracking-[-0.01em] text-ink">
              <Money value={p.value} />
            </span>
            <span className="text-xs text-muted-ink">{p.note}</span>
          </div>
        ))}
      </div>

      {holdings.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-rule px-4 py-6 text-center">
          <p className="text-md font-medium text-ink">Nothing on {venue.network?.name ?? 'spot'} yet</p>
          <p className="-mt-2 text-sm text-muted-ink">
            {canMove && (conn.freeUsd ?? 0) > 0
              ? `Move some ${quote} from ${perpsName(conn).toLowerCase()} to start swapping`
              : venue.wallet
                ? 'Receive coins here to start swapping'
                : `Deposit ${quote} to start swapping`}
          </p>
          {canMove && (conn.freeUsd ?? 0) > 0 && (
            <Button size="sm" variant="soft" onClick={onMove}>
              <ArrowUpDown className="size-3.5" aria-hidden />
              Move to spot
            </Button>
          )}
        </div>
      ) : (
        <table className="w-full text-left">
          <caption className="sr-only">Spot balances on {VENUES[conn.venue].name}</caption>
          <thead>
            <tr className="text-xs text-muted-ink">
              <th className="pb-2 font-medium">Coin</th>
              <th className="pb-2 text-right font-medium">Amount</th>
              <th className="pb-2 text-right font-medium max-sm:hidden">Value</th>
              <th className="pb-2">
                <span className="sr-only">Swap</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {holdings.map((h) => {
              const swappable = !venue.off && (h.asset === quote || venue.coins.includes(h.asset))
              return (
                <tr key={`${h.asset}:${h.network ?? ''}`}>
                  <td className="py-2.5">
                    <span className="flex items-center gap-2.5">
                      <AssetIcon symbol={iconOf(h.asset)} size="md" />
                      <span className="min-w-0">
                        <span className="block text-md font-semibold text-ink">{h.asset}</span>
                        <span className="block truncate text-xs text-muted-ink">
                          {venue.wallet && !venue.network && h.network ? h.network : nameOf(h.asset)}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="num py-2.5 text-right text-md text-ink">
                    {qty(h.amount)}
                    <span className="block text-xs text-muted-ink sm:hidden">
                      <Money value={h.valueUsd} />
                    </span>
                  </td>
                  <td className="num py-2.5 text-right text-md font-medium text-ink max-sm:hidden">
                    <Money value={h.valueUsd} />
                  </td>
                  <td className="py-2.5 pl-3 text-right">
                    {swappable && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onPick(h.asset, h.asset === quote ? 'buy' : 'sell')}
                        aria-label={h.asset === quote ? `Spend ${quote}` : `Swap ${h.asset}`}
                      >
                        {h.asset === quote ? 'Spend' : 'Swap'}
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

function History({ connectionId, venueName }: { connectionId: string; venueName: string }) {
  const activity = useActivity('swaps', 20)
  const rows = useMemo(
    () =>
      (activity.data?.pages.flatMap((p) => p.activity) ?? []).filter((a) => a.connectionId === connectionId),
    [activity.data, connectionId],
  )
  if (activity.isPending)
    return (
      <div className="flex flex-col gap-3" role="status">
        <span className="sr-only">Loading swaps…</span>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-11 rounded-md" />
        ))}
      </div>
    )
  if (rows.length === 0)
    return (
      <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-rule px-4 py-8 text-center">
        <p className="text-md font-medium text-ink">No swaps yet</p>
        <p className="text-sm text-muted-ink">Swaps, moves and sends on {venueName} land here</p>
      </div>
    )
  return (
    <ul className="-my-1 flex flex-col divide-y divide-hairline">
      {rows.map((row) => {
        const [headline, tail] = splitSummary(row.summary)
        const failed = row.status === 'failed'
        const Icon = failed
          ? CircleAlert
          : row.kind === 'send'
            ? Send
            : row.kind === 'transfer'
              ? ArrowUpDown
              : ArrowLeftRight
        return (
          <li key={row.id} className="flex items-center gap-3 py-2.5">
            <span
              aria-hidden
              className={cn(
                'grid size-9 shrink-0 place-items-center rounded-full',
                failed ? 'bg-down-soft text-down' : 'bg-accent-soft text-accent-ink',
              )}
            >
              <Icon className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="num block truncate text-md font-medium text-ink">{headline}</span>
              <span className="block truncate text-xs text-muted-ink">
                {failed
                  ? 'Didn’t go through'
                  : (tail ?? (row.kind === 'transfer' ? 'Moved' : row.kind === 'send' ? 'Sent' : 'Swapped'))}
              </span>
            </span>
            <span className="shrink-0 text-xs text-muted-ink">{ago(row.createdAt)}</span>
          </li>
        )
      })}
    </ul>
  )
}
