'use client'

import NumberFlow from '@number-flow/react'
import { SPOT_CHART_RANGES, type SpotChartRange, VENUES } from '@soba/core'
import { ChevronDown } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { type ChartPoint, ValueChart } from '@/components/dashboard/value-chart'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import { coinPrice, signedPercent } from '@/lib/format'
import { useSpotChart } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { CoinPicker } from './coin-picker'
import { iconOf, qty, type SpotConnection, type SwapVenue } from './coins'

const RANGE: Record<SpotChartRange, { tab: string; since: string }> = {
  '1d': { tab: '1D', since: 'past 24 hours' },
  '1w': { tab: '1W', since: 'past week' },
  '1m': { tab: '1M', since: 'past month' },
}

const fractionDigits = (price: number) => (price >= 1 ? 2 : price >= 0.01 ? 4 : 6)

function when(t: number, range: SpotChartRange) {
  const d = new Date(t)
  return range === '1d'
    ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: range === '1w' ? '2-digit' : undefined,
      })
}

/** A wallet's network, as a small menu when it has more than one (Sepolia, Base Sepolia…). */
function NetworkPicker({ venue, onPick }: { venue: SwapVenue; onPick: (key: string) => void }) {
  const networks = venue.conn.spot.networks ?? []
  if (!venue.network) return null
  if (networks.length < 2) return <span className="text-sm text-muted-ink">· {venue.network.name}</span>
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`On ${venue.network.name}. Change network`}
        className="flex items-center gap-1 rounded-sm px-1 py-0.5 text-sm font-medium text-body transition-colors hover:bg-control hover:text-ink"
      >
        {venue.network.name}
        <ChevronDown className="size-3.5 text-faint" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        <DropdownMenuRadioGroup value={venue.network.key} onValueChange={onPick}>
          {networks.map((n) => (
            <DropdownMenuRadioItem key={n.key} value={n.key}>
              {n.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Which login the swap runs on, when there is more than one (logo, app, network). */
function AppPicker({
  conn,
  connections,
  onPick,
}: {
  conn: SpotConnection
  connections: SpotConnection[]
  onPick: (id: string) => void
}) {
  const body = (
    <>
      <VenueLogo venue={conn.venue} size="xs" />
      <span className="truncate">
        {VENUES[conn.venue].name} · {MODE_NAME[conn.mode]}
      </span>
    </>
  )
  if (connections.length < 2)
    return <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-ink">{body}</span>
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Swap on ${VENUES[conn.venue].name}. Change`}
        className="-ml-1 flex min-w-0 items-center gap-1.5 rounded-sm px-1 py-0.5 text-sm text-muted-ink transition-colors hover:bg-control hover:text-ink"
      >
        {body}
        <ChevronDown className="size-3.5 shrink-0 text-faint" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        <DropdownMenuRadioGroup value={conn.connectionId} onValueChange={onPick}>
          {connections.map((c) => (
            <DropdownMenuRadioItem key={c.connectionId} value={c.connectionId} className="gap-2">
              <VenueLogo venue={c.venue} size="xs" />
              {VENUES[c.venue].name}
              <span className="text-muted-ink">{MODE_NAME[c.mode]}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The coin you're swapping, on the venue the swap runs on (Cryven's pair
 * header): the pair, its price now and how it moved over the range, and the
 * line from the venue's own spot book (a wallet's DEX pools have no candles:
 * its line is the coin's market price). Scrubbing reads a moment in the headline.
 */
export function PairCard({
  venue,
  connections,
  onPickConnection,
  onPickNetwork,
  coin,
  onCoin,
  price,
  className,
}: {
  venue: SwapVenue
  connections: SpotConnection[]
  onPickConnection: (id: string) => void
  onPickNetwork: (key: string) => void
  coin: string | null
  onCoin: (coin: string) => void
  /** The live price from the swap card's quote; the chart's last close until it arrives. */
  price: number | null
  className?: string
}) {
  if (!coin)
    return (
      <Card className={cn('flex flex-col gap-4', className)}>
        <div className="flex flex-wrap items-center gap-1.5">
          <AppPicker conn={venue.conn} connections={connections} onPick={onPickConnection} />
        </div>
        <div className="flex h-[260px] flex-col items-center justify-center gap-1 rounded-lg bg-raised text-center">
          <p className="text-md font-medium text-ink">{venue.off?.[0] ?? 'Nothing to swap here'}</p>
          <p className="text-sm text-muted-ink">{venue.off?.[1] ?? 'Pick another app'}</p>
        </div>
      </Card>
    )
  return (
    <PairChart
      venue={venue}
      connections={connections}
      onPickConnection={onPickConnection}
      onPickNetwork={onPickNetwork}
      coin={coin}
      onCoin={onCoin}
      price={price}
      className={className}
    />
  )
}

function PairChart({
  venue,
  connections,
  onPickConnection,
  onPickNetwork,
  coin,
  onCoin,
  price,
  className,
}: {
  venue: SwapVenue
  connections: SpotConnection[]
  onPickConnection: (id: string) => void
  onPickNetwork: (key: string) => void
  coin: string
  onCoin: (coin: string) => void
  price: number | null
  className?: string
}) {
  const { conn, coins, holdings } = venue
  const [range, setRange] = useState<SpotChartRange>('1d')
  // Until someone picks a range, a quiet coin steps up to the first range it traded in.
  const [picked, setPicked] = useState(false)
  const [hovered, setHovered] = useState<ChartPoint | null>(null)
  const chart = useSpotChart(conn.connectionId, coin, range)
  const quote = venue.quote

  const points = useMemo<ChartPoint[]>(
    () => (chart.data ?? []).map((p) => ({ t: p.t, value: p.price })),
    [chart.data],
  )
  const quiet = chart.isSuccess && !chart.isPlaceholderData && points.length < 2

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new coin or login starts on a day again
  useEffect(() => {
    setRange('1d')
    setPicked(false)
  }, [coin, conn.connectionId, venue.network?.key])
  useEffect(() => {
    const next = SPOT_CHART_RANGES[SPOT_CHART_RANGES.indexOf(range) + 1]
    if (quiet && !picked && next) setRange(next)
  }, [quiet, picked, range])

  const first = points[0]?.value ?? null
  const now = price ?? points.at(-1)?.value ?? null
  const change = first && now ? now / first - 1 : null
  const tone = (change ?? 0) >= 0 ? 'up' : 'down'
  const shown = hovered?.value ?? now
  const stats = useMemo(() => {
    if (points.length < 2) return null
    const values = points.map((p) => p.value)
    return { high: Math.max(...values), low: Math.min(...values) }
  }, [points])
  const holding = holdings.find((h) => h.asset === coin)

  return (
    <Card className={cn('flex flex-col', className)} aria-labelledby="pair-title">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <CoinPicker coins={coins} holdings={holdings} value={coin} onPick={onCoin} align="start">
            <button
              type="button"
              aria-label={`${coin} to ${quote}, pick another coin`}
              className="-ml-1.5 flex items-center gap-2.5 rounded-md py-1 pr-2 pl-1.5 text-left transition-colors hover:bg-control"
            >
              <span className="flex shrink-0 items-center">
                <AssetIcon symbol={iconOf(coin)} size="lg" className="ring-2 ring-surface" />
                <AssetIcon symbol={quote} size="lg" className="-ml-3 ring-2 ring-surface" />
              </span>
              <span id="pair-title" className="text-xl font-semibold tracking-[-0.01em] text-ink">
                {coin}
                <span className="font-normal text-faint"> / {quote}</span>
              </span>
              <ChevronDown className="size-4 text-muted-ink" aria-hidden />
            </button>
          </CoinPicker>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1">
            <AppPicker conn={conn} connections={connections} onPick={onPickConnection} />
            <NetworkPicker venue={venue} onPick={onPickNetwork} />
            {venue.wallet && <span className="text-xs text-faint">· market price</span>}
          </span>
        </div>
        <SegmentedControl
          label="Range"
          size="sm"
          options={SPOT_CHART_RANGES.map((r) => ({ value: r, label: RANGE[r].tab }))}
          value={range}
          onChange={(v) => {
            setPicked(true)
            setRange(v as SpotChartRange)
          }}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="num text-4xl font-semibold tracking-[-0.03em] text-ink">
          {shown === null ? (
            chart.isPending ? (
              <Skeleton className="inline-block h-10 w-44 align-middle" />
            ) : (
              '—'
            )
          ) : (
            <NumberFlow
              value={shown}
              locales="en-US"
              format={{
                style: 'currency',
                currency: 'USD',
                minimumFractionDigits: 2,
                maximumFractionDigits: fractionDigits(shown),
              }}
            />
          )}
        </p>
        <p className="num text-md">
          {hovered ? (
            <span className="text-muted-ink">{when(hovered.t, range)}</span>
          ) : (
            change !== null && (
              <>
                <span className={cn('font-medium', tone === 'up' ? 'text-up' : 'text-down')}>
                  {signedPercent(change)}
                </span>
                <span className="text-muted-ink"> {RANGE[range].since}</span>
              </>
            )
          )}
        </p>
      </div>

      {chart.isError || (quiet && (picked || range === '1m')) ? (
        <div className="mt-4 flex h-[200px] flex-col items-center justify-center gap-1 rounded-lg bg-raised text-center sm:h-[260px]">
          <p className="text-md font-medium text-ink">
            {chart.isError
              ? `No ${coin} history right now`
              : `No ${coin} trades in the ${RANGE[range].since}`}
          </p>
          <p className="text-sm text-muted-ink">
            {venue.wallet ? 'Market price' : `On ${VENUES[conn.venue].name} ${MODE_NAME[conn.mode]}`}
            {!chart.isError && range !== '1m' && (
              <>
                {' · '}
                <button
                  type="button"
                  onClick={() => setRange(SPOT_CHART_RANGES[SPOT_CHART_RANGES.indexOf(range) + 1] ?? '1m')}
                  className="font-medium text-accent-ink hover:underline"
                >
                  Show a longer range
                </button>
              </>
            )}
          </p>
        </div>
      ) : (
        <ValueChart
          points={points}
          tone={tone}
          onHover={setHovered}
          label={`${coin} in ${quote}, ${RANGE[range].since}${stats ? `: low ${coinPrice(stats.low)}, high ${coinPrice(stats.high)}` : ''}`}
          className="mt-4 h-[200px] sm:h-[260px]"
        />
      )}

      <dl className="mt-3 grid grid-cols-3 divide-x divide-hairline rounded-lg bg-raised py-3 text-center">
        {[
          { term: 'High', value: stats ? coinPrice(stats.high) : '—' },
          { term: 'Low', value: stats ? coinPrice(stats.low) : '—' },
          {
            term: 'You hold',
            value: holding ? (
              <>
                {qty(holding.amount)} <span className="text-muted-ink">{coin}</span>
              </>
            ) : (
              `0 ${coin}`
            ),
          },
        ].map((s) => (
          <div key={s.term} className="flex min-w-0 flex-col gap-0.5 px-3">
            <dt className="text-xs text-muted-ink">{s.term}</dt>
            <dd className="num truncate text-md font-semibold text-ink">{s.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
