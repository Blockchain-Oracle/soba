'use client'

import {
  type AssetQuote,
  BETS_ASSET,
  type ConnectionHealth,
  HOLDING_TYPE_LABEL,
  type Merged,
  type MergedAsset,
  mergeHoldings,
  type PortfolioConnection,
  VENUES,
} from '@soba/core'
import { ChevronDown, PieChart, TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AllocationDonut, type Slice } from '@/components/kit/allocation-donut'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { ChangePill, Money } from '@/components/kit/money'
import { buttonClasses } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { type DotTone, StatusDot } from '@/components/ui/status-dot'
import { compactQty } from '@/lib/format'
import { useAssetQuotes, useEarn, useMe, usePerps, usePortfolio } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { shortAddress } from '@/lib/venues'

type View = 'asset' | 'app' | 'type'

/** Coins worth a dollar: they don't move, so they're never "top" or "worst". */
const STABLE = new Set(['USDC', 'USDT', 'DAI', 'USDE', 'PYUSD', 'FDUSD'])
/** Movers shown at most. */
const MOVERS = 5

const DOT: Record<ConnectionHealth, DotTone> = {
  live: 'live',
  connecting: 'connecting',
  stale: 'stale',
  error: 'error',
}
const HEALTH_WORD: Record<ConnectionHealth, string> = {
  live: 'Live',
  connecting: 'Connecting',
  stale: 'Not updating',
  error: 'Not working',
}

/** "Hyperliquid", or "Hyperliquid · 0x4f…2a" when two apps of one venue are connected. */
function appName(c: Pick<PortfolioConnection, 'venue' | 'accountRef'>, all: PortfolioConnection[]): string {
  const twins = all.filter((x) => x.venue === c.venue).length > 1
  return twins ? `${VENUES[c.venue].name} · ${shortAddress(c.accountRef)}` : VENUES[c.venue].name
}

function assetLabel(asset: string): string {
  return asset === BETS_ASSET ? 'Polymarket bets' : asset
}

function AssetMark({ asset, size = 'md' }: { asset: string; size?: 'sm' | 'md' }) {
  return asset === BETS_ASSET ? (
    <VenueLogo venue="polymarket" size={size} />
  ) : (
    <AssetIcon symbol={asset} size={size} />
  )
}

/** One merged asset: its total, today's move, and (opened) which apps hold it. */
function AssetRow({
  a,
  quote,
  connections,
}: {
  a: MergedAsset
  quote: AssetQuote | undefined
  connections: PortfolioConnection[]
}) {
  const [open, setOpen] = useState(false)
  const venues = [...new Set(a.parts.map((p) => p.venue))]
  const apps = [...new Set(a.parts.map((p) => p.connectionId))]
  return (
    <li className="border-b border-hairline last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised sm:grid-cols-[minmax(0,1fr)_110px_90px_120px_20px] sm:px-5"
      >
        <span className="flex min-w-0 items-center gap-3">
          <AssetMark asset={a.asset} />
          <span className="min-w-0">
            <span className="block truncate text-md font-semibold text-ink">{assetLabel(a.asset)}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-ink">
              <span className="flex -space-x-1">
                {venues.slice(0, 4).map((v) => (
                  <VenueLogo key={v} venue={v} size="xs" className="ring-2 ring-surface" />
                ))}
              </span>
              {apps.length === 1
                ? appName(connections.find((c) => c.connectionId === apps[0])!, connections)
                : `${apps.length} apps`}
            </span>
          </span>
        </span>
        <span className="num text-right text-sm text-body max-sm:hidden">
          {a.amount !== null ? compactQty(a.amount) : '—'}
        </span>
        <span className="flex justify-end max-sm:hidden">
          {quote?.change24h != null && !STABLE.has(a.asset) ? (
            <ChangePill value={quote.change24h} size="xs" />
          ) : null}
        </span>
        <span className="flex flex-col items-end">
          <Money value={a.valueUsd} className="text-md font-medium text-ink" />
          <span className="flex items-center gap-1.5">
            <span className="hidden h-1 w-14 overflow-hidden rounded-full bg-control sm:block" aria-hidden>
              <span
                className="block h-full rounded-full bg-accent"
                style={{ width: `${Math.max(2, a.share * 100)}%` }}
              />
            </span>
            <span className="num text-xs text-muted-ink">
              {a.share < 0.005 ? '<1%' : `${Math.round(a.share * 100)}%`}
            </span>
          </span>
        </span>
        <ChevronDown
          className={cn('size-4 text-faint transition-transform max-sm:hidden', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <ul className="bg-raised px-4 pb-2 sm:px-5" aria-label={`${assetLabel(a.asset)} by app`}>
          {a.parts.map((p) => {
            const conn = connections.find((c) => c.connectionId === p.connectionId)
            return (
              <li
                key={`${p.connectionId}:${p.type}:${p.network ?? ''}`}
                className="flex items-center gap-3 border-b border-hairline py-2.5 last:border-b-0"
              >
                <VenueLogo venue={p.venue} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">
                    {conn ? appName(conn, connections) : VENUES[p.venue].name}
                  </span>
                  <span className="text-xs text-muted-ink">
                    {p.type === 'futures'
                      ? p.valueUsd < 0
                        ? 'Futures open loss'
                        : 'Futures margin and open PnL'
                      : p.type === 'earn'
                        ? `Earning · ${p.label ?? ''}`
                        : HOLDING_TYPE_LABEL[p.type]}
                    {p.network ? ` · ${p.network}` : ''}
                  </span>
                </span>
                {p.amount !== null && <span className="num text-sm text-body">{compactQty(p.amount)}</span>}
                <Money value={p.valueUsd} className="w-24 text-right text-sm text-ink" />
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}

/** The donut's slices for one split: by asset, by app or by type. */
function sliceBy(view: View, merged: Merged, connections: PortfolioConnection[]): Slice[] {
  if (view === 'app')
    return merged.byApp.map((a) => {
      const conn = connections.find((c) => c.connectionId === a.connectionId)
      return {
        key: a.connectionId,
        label: conn ? appName(conn, connections) : VENUES[a.venue].name,
        valueUsd: a.valueUsd,
        share: a.share,
        icon: <VenueLogo venue={a.venue} size="xs" />,
      }
    })
  if (view === 'type')
    return merged.byType.map((t) => ({
      key: t.type,
      label: HOLDING_TYPE_LABEL[t.type],
      valueUsd: t.valueUsd,
      share: t.share,
    }))
  return merged.assets.map((a) => ({
    key: a.asset,
    label: assetLabel(a.asset),
    valueUsd: a.valueUsd,
    share: a.share,
    icon: <AssetMark asset={a.asset} size="sm" />,
  }))
}

/**
 * Portfolio (plan R4-5): everything held across every app, merged by asset
 * (one USDC row is Hyperliquid's margin plus Binance's and a wallet's USDC),
 * how it splits by asset, app and type, today's biggest movers either way,
 * and each app with its health. The merged rows add up to each app's own total.
 */
export function PortfolioPage() {
  const portfolio = usePortfolio('me')
  const mode = useMe().data?.viewMode ?? 'live'
  const perps = usePerps(mode)
  const [view, setView] = useState<View>('asset')
  const [movers, setMovers] = useState<'top' | 'worst'>('top')
  const connections = portfolio.data?.connections ?? []
  const earn = useEarn()
  const merged = useMemo(() => mergeHoldings(connections, earn.data ?? []), [connections, earn.data])
  const earningUsd = merged.byType.find((t) => t.type === 'earn')?.valueUsd ?? 0
  const coins = merged.assets.map((a) => a.asset).filter((a) => a !== BETS_ASSET)
  const llama = useAssetQuotes(coins)

  /** DefiLlama's quote, else Hyperliquid's own 24h move for coins it lists. */
  const quoteOf = (asset: string): AssetQuote | undefined => {
    const q = llama.data?.[asset]
    if (q) return q
    const perp = perps.data?.find((m) => m.symbol === asset)
    return perp ? { price: perp.price, change24h: perp.change24h } : undefined
  }

  /** The donut's slices for the chosen split (an open loss has no arc; the table shows it). */
  const slices: Slice[] = sliceBy(view, merged, connections).filter((x) => x.share > 0)

  const moving = merged.assets
    .filter((a) => a.asset !== BETS_ASSET && !STABLE.has(a.asset))
    .flatMap((a) => {
      const change = quoteOf(a.asset)?.change24h
      if (change === null || change === undefined) return []
      // Today's move in dollars on what's held now: value − value / (1 + change).
      return [{ a, change, usd: a.valueUsd - a.valueUsd / (1 + change) }]
    })
    .sort((x, y) => (movers === 'top' ? y.change - x.change : x.change - y.change))
    .slice(0, MOVERS)

  if (portfolio.isPending)
    return (
      <Loading label="Loading your portfolio" className="flex flex-col gap-4">
        <Skeleton className="h-12 w-60" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
        <Skeleton className="h-80 rounded-lg" />
      </Loading>
    )

  if (!connections.length)
    return (
      <>
        <PageHeader title="Portfolio" description={`Everything you hold · ${MODE_NAME[mode]}`} />
        <EmptyState
          icon={PieChart}
          title={`No apps connected on ${MODE_NAME[mode]}`}
          body="Connect an exchange, a wallet or Polymarket to see everything in one place."
          action={
            <Link href={ROUTES.apps} className={buttonClasses('primary', 'md')}>
              Connect an app
            </Link>
          }
        />
      </>
    )

  return (
    <>
      <PageHeader
        title="Portfolio"
        description={`${connections.length} ${connections.length === 1 ? 'app' : 'apps'} · ${MODE_NAME[mode]}${earningUsd > 0 ? ' · including what you earn on' : ''}`}
        actions={<Money value={merged.totalUsd} className="text-2xl font-semibold text-ink" />}
      />

      {merged.over.length > 0 && (
        <p className="mb-4 flex items-start gap-2 rounded-md bg-warn-soft px-3.5 py-2.5 text-sm text-body">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          {merged.over
            .map((o) => `${VENUES[o.venue].name}'s coins come to more than its own total`)
            .join('. ')}
          . Their rows follow the coins.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title="Allocation"
            action={
              <SegmentedControl
                size="sm"
                label="Split by"
                value={view}
                onChange={(v) => setView(v as View)}
                options={[
                  { value: 'asset', label: 'Asset' },
                  { value: 'app', label: 'App' },
                  { value: 'type', label: 'Type' },
                ]}
              />
            }
          />
          <AllocationDonut
            slices={slices}
            center={<Money value={merged.totalUsd} compact />}
            caption={
              view === 'asset'
                ? `${merged.assets.length} assets`
                : view === 'app'
                  ? `${merged.byApp.length} apps`
                  : 'by type'
            }
          />
        </Card>

        <Card>
          <CardHeader
            title="Today"
            description="Your coins’ moves over 24 hours"
            action={
              <SegmentedControl
                size="sm"
                label="Movers"
                value={movers}
                onChange={(v) => setMovers(v as 'top' | 'worst')}
                options={[
                  { value: 'top', label: 'Top' },
                  { value: 'worst', label: 'Worst' },
                ]}
              />
            }
          />
          {moving.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-ink">
              {llama.isPending ? 'Reading today’s prices…' : 'Nothing here moves: only dollars and bets.'}
            </p>
          ) : (
            <ul className="flex flex-col">
              {moving.map(({ a, change, usd }) => (
                <li
                  key={a.asset}
                  className="flex items-center gap-3 border-b border-hairline py-2.5 last:border-b-0"
                >
                  <AssetMark asset={a.asset} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-md font-medium text-ink">{a.asset}</span>
                  <Money value={usd} signed tone className="text-sm" />
                  <ChangePill value={change} size="xs" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card padded={false} className="mt-4 overflow-hidden">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-hairline px-4 py-2.5 text-2xs font-medium tracking-[0.06em] text-muted-ink uppercase sm:grid-cols-[minmax(0,1fr)_110px_90px_120px_20px] sm:px-5">
          <span>Asset</span>
          <span className="text-right max-sm:hidden">Amount</span>
          <span className="text-right max-sm:hidden">24h</span>
          <span className="text-right">Value</span>
          <span aria-hidden className="max-sm:hidden" />
        </div>
        <ul aria-label="Holdings by asset">
          {merged.assets.map((a) => (
            <AssetRow key={a.asset} a={a} quote={quoteOf(a.asset)} connections={connections} />
          ))}
        </ul>
      </Card>

      <h2 className="mt-6 mb-3 text-base font-semibold text-ink">Apps</h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Apps">
        {connections.map((c) => {
          const share = merged.byApp.find((a) => a.connectionId === c.connectionId)?.share ?? 0
          return (
            <li key={c.connectionId}>
              <Card className="flex h-full flex-col gap-3">
                <div className="flex items-center gap-3">
                  <VenueLogo venue={c.venue} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-md font-semibold text-ink">
                      {appName(c, connections)}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-muted-ink">
                      <StatusDot tone={DOT[c.health]} pulse={c.health === 'connecting'} />
                      {HEALTH_WORD[c.health]}
                    </span>
                  </span>
                  <span className="num text-sm text-muted-ink">{Math.round(share * 100)}%</span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted-ink">Value</dt>
                    <dd>
                      <Money value={c.valueUsd} className="font-medium text-ink" />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-ink">
                      {VENUES[c.venue].kind === 'wallet' ? 'Coins' : 'Free to trade'}
                    </dt>
                    <dd className="num text-body">
                      {VENUES[c.venue].kind === 'wallet' ? c.holdings.length : <Money value={c.freeUsd} />}
                    </dd>
                  </div>
                </dl>
                {c.health === 'error' && c.lastError && (
                  <p className="text-xs text-down">
                    {c.lastError}{' '}
                    <Link href={ROUTES.apps} className="font-medium underline">
                      Fix in Apps
                    </Link>
                  </p>
                )}
              </Card>
            </li>
          )
        })}
      </ul>
    </>
  )
}
