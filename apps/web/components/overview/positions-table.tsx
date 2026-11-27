'use client'

import {
  type Holding,
  modeTagFor,
  type PortfolioConnection,
  type Position,
  type PredictionPosition,
  RISK,
  VENUES,
} from '@soba/core'
import { compactUsd, formatCents, formatQty } from '@soba/glass-format'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, ChevronRight, ExternalLink, Inbox } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ClaimButton } from '@/components/bets/claim-lazy'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { DataList, DataRow } from '@/components/kit/data-list'
import { Money } from '@/components/kit/money'
import { OrderList } from '@/components/kit/order-list'
import { SharePnl } from '@/components/kit/share-pnl'
import { TradeActions } from '@/components/kit/trade-actions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { ResponsiveSheet } from '@/components/ui/responsive-sheet'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { ago, compactQty, marketPrice, money, signedPercent } from '@/lib/format'
import { type Source, usePortfolio } from '@/lib/queries'
import { betRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'

export type Row =
  | { kind: 'perp'; key: string; value: number; conn: PortfolioConnection; p: Position }
  | { kind: 'bet'; key: string; value: number; conn: PortfolioConnection; p: PredictionPosition }
  | { kind: 'spot'; key: string; value: number; conn: PortfolioConnection; p: Holding }

type Tab = 'all' | 'perp' | 'bet' | 'spot' | 'orders'

/** Rows before "Show all". */
const FIRST_ROWS = 10
/** The liquidation bar is full at this distance: anything further is comfortably safe. */
const LIQ_BAR_FULL_PCT = 50

function rowsOf(connections: PortfolioConnection[]): Row[] {
  return connections
    .flatMap((conn): Row[] => [
      ...conn.positions.map((p) => ({
        kind: 'perp' as const,
        key: `${conn.connectionId}:${p.instrument}:${p.side}`,
        value: Math.abs(p.size * p.markPrice),
        conn,
        p,
      })),
      ...conn.predictions.map((p) => ({
        kind: 'bet' as const,
        key: `${conn.connectionId}:${p.tokenId}`,
        value: p.valueUsd,
        conn,
        p,
      })),
      ...conn.holdings.map((p) => ({
        kind: 'spot' as const,
        key: `${conn.connectionId}:${p.asset}:${p.network ?? ''}`,
        value: p.valueUsd,
        conn,
        p,
      })),
    ])
    .sort((a, b) => b.value - a.value)
}

function endsLabel(endsAt: number | null): string | null {
  if (!endsAt) return null
  const hours = (endsAt - Date.now()) / 3_600_000
  if (hours < 0) return 'Awaiting result'
  if (hours < 48) return `Ends in ${Math.max(1, Math.round(hours))} h`
  return `Ends ${new Date(endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}

function rowName(row: Row): string {
  if (row.kind === 'perp') return `${row.p.symbol} ${row.p.side} ${row.p.leverage}x`
  if (row.kind === 'bet') return row.p.title
  return row.p.network ? `${row.p.asset} on ${row.p.network}` : row.p.asset
}

/** A coin's icon with the app it sits on, as a small badge in the corner. */
function MarketIcon({ row }: { row: Row }) {
  const symbol = row.kind === 'perp' ? row.p.symbol : row.kind === 'spot' ? row.p.asset : row.p.outcome
  return (
    <span className="relative shrink-0">
      {row.kind === 'bet' ? (
        <VenueLogo venue={row.conn.venue} size="lg" className="rounded-full" />
      ) : (
        <AssetIcon symbol={symbol} size="lg" />
      )}
      {row.kind !== 'bet' && (
        <VenueLogo
          venue={row.conn.venue}
          size="xs"
          className="absolute -right-1 -bottom-1 ring-2 ring-surface"
        />
      )}
    </span>
  )
}

function MarketCell({ row }: { row: Row }) {
  if (row.kind === 'perp') {
    const p = row.p
    return (
      <div className="flex min-w-0 items-center gap-3">
        <MarketIcon row={row} />
        <div className="@container min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-md font-semibold text-ink">
            {p.symbol}
            <Badge tone={p.side === 'long' ? 'up' : 'down'} size="xs">
              {p.side === 'long' ? 'Long' : 'Short'} {p.leverage}x
            </Badge>
          </p>
          {/* Size and entry always; the mark joins when the column itself has room for all three. */}
          <p className="num truncate text-xs text-muted-ink">
            {compactQty(p.size)} · entry {marketPrice(p.entryPrice, { dollar: false })}
            <span className="hidden @[15rem]:inline">
              {' '}
              · mark {marketPrice(p.markPrice, { dollar: false })}
            </span>
          </p>
        </div>
      </div>
    )
  }
  if (row.kind === 'bet') {
    const p = row.p
    return (
      <div className="flex min-w-0 items-center gap-3">
        <MarketIcon row={row} />
        <div className="min-w-0">
          <p className="truncate text-md font-semibold text-ink">{p.title}</p>
          <p className="num truncate text-xs text-muted-ink">
            {p.outcome} {formatCents(p.price)} · {formatQty(p.shares)} shares · avg {formatCents(p.avgPrice)}
          </p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex min-w-0 items-center gap-3">
      <MarketIcon row={row} />
      <div className="min-w-0">
        <p className="truncate text-md font-semibold text-ink">
          {row.p.asset}
          {row.p.network && <span className="font-normal text-muted-ink"> · {row.p.network}</span>}
        </p>
        <p className="num truncate text-xs text-muted-ink">{formatQty(row.p.amount)} held</p>
      </div>
    </div>
  )
}

function pnlOf(row: Row): { usd: number; pct: number } | null {
  if (row.kind === 'perp') return { usd: row.p.unrealizedPnlUsd, pct: row.p.returnOnMargin }
  if (row.kind === 'bet') return { usd: row.p.pnlUsd, pct: row.p.pnlPct }
  // Wallet coins have profit only where Nansen knows what they cost.
  if (row.p.pnlUsd === undefined || !row.p.costUsd) return null
  return { usd: row.p.pnlUsd, pct: row.p.pnlUsd / row.p.costUsd }
}

function PnlCell({ row }: { row: Row }) {
  const pnl = pnlOf(row)
  if (!pnl) return <span className="text-sm text-faint md:text-right">—</span>
  return (
    // Dollars over percent, like the trade page's position row: fits any column width.
    <div className="flex flex-col md:items-end">
      <Money value={pnl.usd} signed tone compact className="text-md font-medium whitespace-nowrap" />
      <span className={cn('num text-xs max-md:hidden', pnl.pct >= 0 ? 'text-up' : 'text-down')}>
        {signedPercent(pnl.pct)}
      </span>
    </div>
  )
}

/** Zentra's status bar: how far from liquidation (fuller is safer), or a bet's end. */
function RiskCell({ row }: { row: Row }) {
  if (row.kind === 'perp' && row.p.liquidationDistancePct !== null) {
    const d = row.p.liquidationDistancePct
    const tone = d < RISK.urgentLiqDistancePct ? 'bg-down' : d < RISK.warnLiqDistancePct ? 'bg-warn' : 'bg-up'
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className={cn('font-medium', d < RISK.warnLiqDistancePct ? 'text-warn' : 'text-body')}>
            {d < RISK.warnLiqDistancePct && <span className="sr-only">At risk: </span>}
            {/* Short enough for the column on one line; the column says what it's a distance to. */}
            {d < 100 ? d.toFixed(1) : Math.round(d).toLocaleString('en-US')}% away
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-control" aria-hidden>
          <div
            className={cn('h-full rounded-full', tone)}
            style={{ width: `${Math.min(100, (d / LIQ_BAR_FULL_PCT) * 100)}%` }}
          />
        </div>
      </div>
    )
  }
  if (row.kind === 'perp') return <span className="text-xs text-muted-ink">None</span>
  if (row.kind === 'bet') {
    return row.p.redeemable ? (
      <Badge tone="up" size="xs">
        Won
      </Badge>
    ) : (
      <span className="text-xs text-muted-ink">{endsLabel(row.p.endsAt) ?? 'No end date'}</span>
    )
  }
  return <span className="text-xs text-faint">—</span>
}

/**
 * Everything held, across apps, in one table (Zentra's transactions table):
 * perps, bets and wallet coins, largest first. A row opens its detail, where
 * it can be acted on with the same presets as the glasses.
 */
export function PositionsTable({
  source,
  connectionId,
  onClearConnection,
  only,
}: {
  source: Source
  connectionId?: string | null
  onClearConnection?: () => void
  /** One kind only, with no switcher of its own (an app page's tab owns the choice). */
  only?: Exclude<Tab, 'all'>
}) {
  const portfolio = usePortfolio(source)
  const [picked, setTab] = useState<Tab>('all')
  const tab = only ?? picked
  const [showAll, setShowAll] = useState(false)
  const [openKey, setOpenKey] = useState<string | null>(null)

  const all = useMemo(
    () =>
      rowsOf(
        (portfolio.data?.connections ?? []).filter((c) => !connectionId || c.connectionId === connectionId),
      ),
    [portfolio.data, connectionId],
  )
  const counts = { all: all.length, perp: 0, bet: 0, spot: 0 }
  for (const r of all) counts[r.kind]++
  const inView = (portfolio.data?.connections ?? []).filter(
    (c) => !connectionId || c.connectionId === connectionId,
  )
  const orders = inView.flatMap((c) => c.orders)
  const rows = tab === 'all' ? all : tab === 'orders' ? [] : all.filter((r) => r.kind === tab)
  const shown = showAll ? rows : rows.slice(0, FIRST_ROWS)
  // Keep the open row live: look it up again on every update.
  const open = openKey ? (all.find((r) => r.key === openKey) ?? null) : null
  const narrowedTo = connectionId
    ? portfolio.data?.connections.find((c) => c.connectionId === connectionId)
    : null

  if (portfolio.isPending) {
    return (
      <Card>
        <Loading label="Loading your positions" className="flex flex-col gap-3">
          <Skeleton className="h-5 w-40" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-9 rounded-full" />
              <Skeleton className="h-9 flex-1" />
            </div>
          ))}
        </Loading>
      </Card>
    )
  }

  const tabs = (
    [
      { value: 'all', label: `All ${counts.all}` },
      counts.perp ? { value: 'perp', label: `Perps ${counts.perp}` } : null,
      counts.bet ? { value: 'bet', label: `Bets ${counts.bet}` } : null,
      counts.spot ? { value: 'spot', label: `Coins ${counts.spot}` } : null,
      orders.length ? { value: 'orders', label: `Orders ${orders.length}` } : null,
    ] as const
  ).filter((t): t is { value: Tab; label: string } => t !== null)

  return (
    <Card padded={false} aria-labelledby={only ? undefined : 'positions-title'}>
      {/* Inside an app's tab, the tab is the heading. */}
      {only ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-5 sm:pt-5">
          <div className="flex items-center gap-2">
            <h2 id="positions-title" className="text-base font-semibold text-ink">
              Positions and holdings
            </h2>
            {narrowedTo && onClearConnection && (
              <Button size="sm" variant="soft" onClick={onClearConnection}>
                {VENUES[narrowedTo.venue].name} only · show all
              </Button>
            )}
          </div>
          {(tabs.length > 2 || orders.length > 0) && (
            <SegmentedControl
              label="Show"
              size="sm"
              options={tabs}
              value={tab}
              onChange={(value) => {
                setTab(value as Tab)
                setShowAll(false)
              }}
            />
          )}
        </div>
      )}

      {tab === 'orders' ? (
        <OrderList orders={orders} connections={inView} readOnly={false} className="px-4 pt-2 pb-3 sm:px-5" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Inbox}
          compact
          title={narrowedTo ? `Nothing open on ${VENUES[narrowedTo.venue].name}` : 'Nothing open right now'}
          body="Positions, bets and coins show here as soon as an app holds them."
        />
      ) : (
        <>
          <div className="mt-4 hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_20px] gap-4 border-b border-hairline px-5 pb-2 text-xs font-medium text-muted-ink md:grid">
            <span>Market</span>
            <span className="text-right">Value</span>
            <span className="text-right">PnL</span>
            {/* A perp's distance to liquidation, a bet's end. */}
            <span>Liquidation / end</span>
            <span />
          </div>
          <ul className="mt-2 md:mt-0">
            {shown.map((row) => (
              <li key={row.key} className="border-b border-hairline last:border-0">
                <button
                  type="button"
                  onClick={() => setOpenKey(row.key)}
                  aria-haspopup="dialog"
                  aria-label={`${rowName(row)}, ${money(row.value)}. Open details`}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_20px]"
                >
                  <MarketCell row={row} />
                  <div className="text-right md:contents">
                    <Money
                      value={row.value}
                      compact
                      className="block text-md font-medium text-ink md:text-right"
                    />
                    <PnlCell row={row} />
                    <div className="hidden text-left md:block">
                      <RiskCell row={row} />
                    </div>
                    <ChevronRight className="hidden size-4 text-faint md:block" aria-hidden />
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {rows.length > FIRST_ROWS && (
            <div className="flex justify-center border-t border-hairline p-2.5">
              <Button variant="ghost" size="sm" onClick={() => setShowAll((s) => !s)}>
                {showAll ? 'Show fewer' : `Show all ${rows.length}`}
              </Button>
            </div>
          )}
        </>
      )}

      <ResponsiveSheet
        open={open !== null}
        onOpenChange={(o) => !o && setOpenKey(null)}
        title={open ? rowName(open) : ''}
        description={
          open
            ? `${VENUES[open.conn.venue].name} · ${modeTagFor(open.conn.venue, open.conn.mode)}`
            : undefined
        }
        icon={open ? <MarketIcon row={open} /> : undefined}
        className="flex flex-col gap-6"
      >
        {open && <Detail row={open} readOnly={false} />}
      </ResponsiveSheet>
    </Card>
  )
}

interface CoinContextDto {
  perp: {
    volumeUsd: number
    pressureUsd: number
    traders: number
    fundingAnnual: number
    openInterestUsd: number
    priceChange: number | null
  } | null
  flow: { exchangeNetUsd: number | null; whaleNetUsd: number | null } | null
  asOf: number
}

/** The coin's last 24 hours from Nansen, read when the detail opens (cached per coin on the server). */
function MarketContext({ symbol }: { symbol: string }) {
  const query = useQuery({
    queryKey: ['market', symbol],
    queryFn: () =>
      api<{ available: boolean; context: CoinContextDto | null }>(
        `/api/market/${encodeURIComponent(symbol)}`,
      ),
    staleTime: 10 * 60_000,
  })
  if (query.isPending) {
    return (
      <Loading label={`Loading ${symbol}’s last 24 hours`}>
        <Skeleton className="h-40 rounded-md" />
      </Loading>
    )
  }
  const c = query.data?.context
  if (!query.data?.available || !c) return null
  const { perp, flow } = c
  return (
    <section aria-label={`${symbol} in the last 24 hours`}>
      <h3 className="text-sm font-semibold text-ink">Last 24 hours</h3>
      <DataList className="mt-1">
        {perp && (
          <>
            <DataRow
              label={perp.pressureUsd >= 0 ? 'Buyers led by' : 'Sellers led by'}
              tone={perp.pressureUsd >= 0 ? 'up' : 'down'}
            >
              {compactUsd(perp.pressureUsd)}
            </DataRow>
            <DataRow label="Traded">
              {compactUsd(perp.volumeUsd)} · {perp.traders.toLocaleString('en-US')} traders
            </DataRow>
            <DataRow label="Open interest">{compactUsd(perp.openInterestUsd)}</DataRow>
            <DataRow label="Funding">
              {perp.fundingAnnual >= 0 ? '+' : '−'}
              {Math.abs(perp.fundingAnnual * 100).toFixed(1)}% a year
            </DataRow>
            {perp.priceChange !== null && (
              <DataRow label="Price" tone={perp.priceChange >= 0 ? 'up' : 'down'}>
                {signedPercent(perp.priceChange, 1)}
              </DataRow>
            )}
          </>
        )}
        {flow?.exchangeNetUsd ? (
          <DataRow label={flow.exchangeNetUsd > 0 ? 'Into exchanges' : 'Out of exchanges'}>
            {compactUsd(flow.exchangeNetUsd)}
          </DataRow>
        ) : null}
        {flow?.whaleNetUsd ? (
          <DataRow label={flow.whaleNetUsd > 0 ? 'Whales added' : 'Whales cut'}>
            {compactUsd(flow.whaleNetUsd)}
          </DataRow>
        ) : null}
      </DataList>
      <p className="mt-2 text-xs text-faint">Market and on-chain money · updated {ago(c.asOf)}</p>
    </section>
  )
}

function Detail({ row, readOnly }: { row: Row; readOnly: boolean }) {
  if (row.kind === 'perp') {
    const p = row.p
    const urgent = p.liquidationDistancePct !== null && p.liquidationDistancePct < RISK.warnLiqDistancePct
    return (
      <>
        <DataList>
          <DataRow label="Open PnL" tone={p.unrealizedPnlUsd >= 0 ? 'up' : 'down'}>
            <Money value={p.unrealizedPnlUsd} signed /> ({signedPercent(p.returnOnMargin, 1)})
          </DataRow>
          <DataRow label="Size">
            {formatQty(p.size)} {p.symbol} · <Money value={Math.abs(p.size * p.markPrice)} />
          </DataRow>
          <DataRow label="Entry">{marketPrice(p.entryPrice)}</DataRow>
          <DataRow label="Mark">{marketPrice(p.markPrice)}</DataRow>
          <DataRow label="Leverage">
            {p.leverage}x {p.marginMode}
          </DataRow>
          <DataRow label="Liquidation" tone={urgent ? 'warn' : undefined}>
            {p.liquidationPrice === null
              ? 'None'
              : `${marketPrice(p.liquidationPrice)} · ${p.liquidationDistancePct?.toFixed(1)}% away`}
          </DataRow>
          <DataRow label="Stop">{p.stopPrice === null ? 'None set' : marketPrice(p.stopPrice)}</DataRow>
          <DataRow label="Target">
            {p.takeProfitPrice === null ? 'None set' : marketPrice(p.takeProfitPrice)}
          </DataRow>
        </DataList>
        <TradeActions conn={row.conn} target={{ kind: 'perp', p }} readOnly={readOnly} />
        <SharePnl p={p} app={row.conn.venue} mode={row.conn.mode} />
        <MarketContext symbol={p.symbol} />
      </>
    )
  }
  if (row.kind === 'bet') {
    const p = row.p
    const url = p.slug ? `https://polymarket.com/market/${p.slug}` : 'https://polymarket.com/portfolio'
    return (
      <>
        <DataList>
          <DataRow label="Outcome">{p.outcome}</DataRow>
          <DataRow label="Now">{formatCents(p.price)}</DataRow>
          <DataRow label="Average paid">{formatCents(p.avgPrice)}</DataRow>
          <DataRow label="Shares">{formatQty(p.shares)}</DataRow>
          <DataRow label="Worth">
            <Money value={p.valueUsd} />
          </DataRow>
          <DataRow label="PnL" tone={p.pnlUsd >= 0 ? 'up' : 'down'}>
            <Money value={p.pnlUsd} signed /> ({signedPercent(p.pnlPct, 1)})
          </DataRow>
          <DataRow label="Ends">
            {p.redeemable ? 'Won: ready to claim' : (endsLabel(p.endsAt) ?? 'No end date')}
          </DataRow>
        </DataList>
        {p.redeemable ? (
          !readOnly && <ClaimButton positions={[p]} />
        ) : (
          <TradeActions conn={row.conn} target={{ kind: 'bet', p }} readOnly={readOnly} />
        )}
        {p.eventSlug && !readOnly ? (
          <Link
            href={betRoute(p.eventSlug, p.tokenId)}
            className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-accent-ink hover:underline"
          >
            Open the bet <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        ) : (
          <a
            href={p.redeemable ? 'https://polymarket.com/portfolio' : url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-accent-ink hover:underline"
          >
            Open on Polymarket <ExternalLink className="size-3.5" aria-hidden />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </>
    )
  }
  return (
    <DataList>
      <DataRow label="Amount">
        {formatQty(row.p.amount)} {row.p.asset}
      </DataRow>
      <DataRow label="Worth">
        <Money value={row.p.valueUsd} />
      </DataRow>
      {row.p.costUsd !== undefined && row.p.pnlUsd !== undefined && (
        <>
          <DataRow label="Cost (average paid)">
            <Money value={row.p.costUsd} />
          </DataRow>
          <DataRow label="Profit" tone={row.p.pnlUsd >= 0 ? 'up' : 'down'}>
            <Money value={row.p.pnlUsd} signed />
            {row.p.costUsd > 0 ? ` (${signedPercent(row.p.pnlUsd / row.p.costUsd, 1)})` : ''}
          </DataRow>
        </>
      )}
    </DataList>
  )
}
