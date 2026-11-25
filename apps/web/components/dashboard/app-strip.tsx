'use client'

import { type ConnectionHealth, modeTagFor, type PortfolioConnection, VENUES } from '@soba/core'
import Image from 'next/image'
import Link from 'next/link'
import { compactMoney, signedMoney } from '@/lib/format'
import { type Source, useHistory, usePortfolio } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'

const HEALTH: Record<ConnectionHealth, { label: string; dot: string }> = {
  live: { label: 'Live', dot: 'bg-status' },
  connecting: { label: 'Connecting', dot: 'bg-dim animate-pulse' },
  stale: { label: 'Not updating', dot: 'bg-warn' },
  error: { label: 'Not working', dot: 'bg-down' },
}

/** A tiny line of the app's value (or PnL) over the chart's range. */
function Sparkline({ values, tone }: { values: (number | null)[]; tone: 'up' | 'down' }) {
  const pts = values.flatMap((v, i) => (v === null ? [] : [[i, v] as const]))
  if (pts.length < 2) return <div className="h-8" />
  const xs = pts.map(([x]) => x)
  const ys = pts.map(([, y]) => y)
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
  const w = 120
  const h = 32
  const path = pts
    .map(([x, y], i) => {
      const px = ((x - minX) / Math.max(1, maxX - minX)) * w
      const py = h - ((y - minY) / Math.max(1e-9, maxY - minY)) * (h - 4) - 2
      return `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-8 w-full" aria-hidden>
      <path
        d={path}
        fill="none"
        strokeWidth="1.75"
        vectorEffect="non-scaling-stroke"
        className={tone === 'up' ? 'stroke-up' : 'stroke-down'}
      />
    </svg>
  )
}

/**
 * One tile per connected app: what it's worth, its open PnL, its line over the
 * day, and whether its data is flowing (with the reason when it isn't).
 * Choosing a tile narrows the table below to that app.
 */
export function AppStrip({
  source,
  selected,
  onSelect,
}: {
  source: Source
  selected: string | null
  onSelect: (connectionId: string | null) => void
}) {
  const portfolio = usePortfolio(source)
  const history = useHistory(source, '1d')
  const connections = portfolio.data?.connections ?? []
  if (connections.length === 0) return null

  return (
    <section aria-label="Your apps" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {connections.map((c) => (
        <AppTile
          key={c.connectionId}
          connection={c}
          line={history.data?.connections.find((h) => h.connectionId === c.connectionId)?.pnl ?? []}
          selected={selected === c.connectionId}
          onClick={() => onSelect(selected === c.connectionId ? null : c.connectionId)}
          canFix={source === 'me'}
        />
      ))}
    </section>
  )
}

function AppTile({
  connection: c,
  line,
  selected,
  onClick,
  canFix,
}: {
  connection: PortfolioConnection
  line: (number | null)[]
  selected: boolean
  onClick: () => void
  /** Signed in: an app with a problem links to Apps, where it can be reconnected. */
  canFix: boolean
}) {
  const venue = VENUES[c.venue]
  const health = HEALTH[c.health]
  const lastPnl = [...line].reverse().find((v) => v !== null) ?? 0
  const broken = c.health === 'error'
  return (
    <div
      className={cn(
        'panel flex flex-col transition-shadow duration-150',
        selected
          ? 'shadow-[inset_0_0_0_2px_var(--soba-headline)]'
          : 'hover:shadow-[inset_0_0_0_1px_var(--soba-rule)]',
      )}
    >
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className="flex flex-col gap-3 rounded-[20px] p-4 text-left"
      >
        <div className="flex items-center gap-3">
          <Image src={VENUE_LOGOS[c.venue]} alt="" width={32} height={32} className="size-8 rounded-[9px]" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-headline">{venue.name}</p>
            <p className="flex items-center gap-1.5 text-[12px] text-caption">
              <span className={cn('size-1.5 shrink-0 rounded-full', health.dot)} aria-hidden />
              {broken ? health.label : modeTagFor(c.venue, c.mode)}
              {c.canTrade && !broken ? ' · can trade' : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="num text-[15px] font-semibold text-headline">
              {c.valueUsd === null ? '—' : compactMoney(c.valueUsd)}
            </p>
            {venue.kind === 'wallet' ? (
              // A wallet holds coins; it has no open trades, so there's no PnL to show.
              <p className="text-[12px] text-caption">
                {c.holdings.length} coin{c.holdings.length === 1 ? '' : 's'}
              </p>
            ) : (
              <p className={cn('num text-[12px] font-medium', c.pnlUsd >= 0 ? 'text-up' : 'text-down')}>
                {signedMoney(c.pnlUsd)}
              </p>
            )}
          </div>
        </div>
        {broken && c.lastError ? (
          <p className="line-clamp-2 rounded-[10px] bg-down-soft px-2.5 py-1.5 text-[12px] text-down">
            {c.lastError}
          </p>
        ) : (
          <Sparkline values={line} tone={lastPnl >= 0 ? 'up' : 'down'} />
        )}
      </button>
      {broken && canFix && (
        <Link
          href={ROUTES.apps}
          className="-mt-1 px-4 pb-4 text-[13px] font-medium text-command underline-offset-2 hover:underline focus-visible:underline"
        >
          Fix it in Apps →
        </Link>
      )}
    </div>
  )
}
