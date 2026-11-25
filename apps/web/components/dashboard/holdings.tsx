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
import { compactUsd, formatCents, formatQty, formatUsdPrice } from '@soba/glass-format'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, ExternalLink, X } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { type ReactNode, useMemo, useState } from 'react'
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { ago, money, signedMoney, signedPercent } from '@/lib/format'
import { type Source, usePortfolio } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'

type Row =
  | { kind: 'perp'; key: string; value: number; conn: PortfolioConnection; p: Position }
  | { kind: 'bet'; key: string; value: number; conn: PortfolioConnection; p: PredictionPosition }
  | { kind: 'spot'; key: string; value: number; conn: PortfolioConnection; p: Holding }

type Tab = 'all' | 'perp' | 'bet' | 'spot'

/** How many rows show before "Show all". */
const FIRST_ROWS = 12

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
  if (hours < 0) return 'awaiting result'
  if (hours < 48) return `ends in ${Math.max(1, Math.round(hours))} h`
  return `ends ${new Date(endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}

/**
 * Everything held, across apps, in one list: perps, prediction bets and spot
 * holdings, largest first. A row opens the full detail; trading happens on the
 * glasses, with a read-back.
 */
export function Holdings({
  source,
  connectionId,
  onClearConnection,
}: {
  source: Source
  connectionId: string | null
  onClearConnection: () => void
}) {
  const portfolio = usePortfolio(source)
  const [tab, setTab] = useState<Tab>('all')
  const [showAll, setShowAll] = useState(false)
  const [open, setOpen] = useState<Row | null>(null)

  const all = useMemo(() => {
    const conns = (portfolio.data?.connections ?? []).filter(
      (c) => !connectionId || c.connectionId === connectionId,
    )
    return rowsOf(conns)
  }, [portfolio.data, connectionId])
  const counts = { all: all.length, perp: 0, bet: 0, spot: 0 }
  for (const r of all) counts[r.kind]++
  const rows = tab === 'all' ? all : all.filter((r) => r.kind === tab)
  const shown = showAll ? rows : rows.slice(0, FIRST_ROWS)
  const narrowedTo = connectionId
    ? portfolio.data?.connections.find((c) => c.connectionId === connectionId)
    : null

  if (portfolio.isPending) {
    return (
      <div className="panel h-[360px] animate-pulse" role="status">
        <span className="sr-only">Loading your positions…</span>
      </div>
    )
  }
  if (all.length === 0 && !connectionId) return null

  const tabs = (
    [
      { value: 'all', label: `All ${counts.all}` },
      counts.perp ? { value: 'perp', label: `Perps ${counts.perp}` } : null,
      counts.bet ? { value: 'bet', label: `Bets ${counts.bet}` } : null,
      counts.spot ? { value: 'spot', label: `Holdings ${counts.spot}` } : null,
    ] as const
  ).filter((t): t is { value: Tab; label: string } => t !== null)

  return (
    <section aria-labelledby="holdings-title" className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-6">
        <div className="flex items-center gap-3">
          <h2 id="holdings-title" className="text-[18px] font-bold text-headline">
            Positions and bets
          </h2>
          {narrowedTo && (
            <button
              type="button"
              onClick={onClearConnection}
              className="touch-target inline-flex min-h-7 items-center rounded-[8px] bg-control px-2 text-[12px] font-medium text-caption hover:text-headline"
            >
              {VENUES[narrowedTo.venue].name} only · show all
            </button>
          )}
        </div>
        {tabs.length > 2 && (
          <SegmentedControl
            label="Holding type"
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

      <div className="mt-3 hidden grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_20px] gap-4 border-b border-edge px-6 pb-2 text-[12px] font-medium text-dim md:grid">
        <span>Market</span>
        <span className="text-right">Value</span>
        <span className="text-right">PnL</span>
        <span className="text-right">Risk</span>
        <span />
      </div>
      <ul>
        {shown.map((row) => (
          <li key={row.key}>
            <button
              type="button"
              onClick={() => setOpen(row)}
              aria-haspopup="dialog"
              className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-edge px-5 py-3 text-left transition-colors hover:bg-raised sm:px-6 md:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_20px]"
            >
              <RowMarket row={row} />
              <div className="text-right md:contents">
                <span className="num block text-[15px] font-medium text-headline md:text-right">
                  {money(row.value)}
                </span>
                <RowPnl row={row} />
                <RowRisk row={row} />
                <ChevronRight className="hidden size-4 text-dim md:block" aria-hidden />
              </div>
            </button>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="px-6 py-10 text-center text-sm text-caption">
            {narrowedTo
              ? `Nothing open on ${VENUES[narrowedTo.venue].name} right now.`
              : 'Nothing open right now.'}
          </li>
        )}
      </ul>
      {rows.length > FIRST_ROWS && (
        <div className="flex justify-center p-3">
          <button
            type="button"
            onClick={() => setShowAll((s) => !s)}
            className="rounded-[10px] px-3 py-2 text-sm font-medium text-command hover:bg-soft"
          >
            {showAll ? 'Show fewer' : `Show all ${rows.length}`}
          </button>
        </div>
      )}

      <DetailPanel row={open} onClose={() => setOpen(null)} readOnly={source === 'demo'} />
    </section>
  )
}

function RowMarket({ row }: { row: Row }) {
  const logo = (
    <Image
      src={VENUE_LOGOS[row.conn.venue]}
      alt=""
      width={28}
      height={28}
      className="size-7 shrink-0 rounded-[8px]"
    />
  )
  if (row.kind === 'perp') {
    const p = row.p
    return (
      <div className="flex min-w-0 items-center gap-3">
        {logo}
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium text-headline">
            {p.symbol}{' '}
            <span className={cn('text-[13px]', p.side === 'long' ? 'text-up' : 'text-down')}>
              {p.side} {p.leverage}x
            </span>
          </p>
          <p className="num truncate text-[13px] text-caption">
            {formatQty(p.size)} {p.symbol} · entry {formatUsdPrice(p.entryPrice)} · mark{' '}
            {formatUsdPrice(p.markPrice)}
          </p>
        </div>
      </div>
    )
  }
  if (row.kind === 'bet') {
    const p = row.p
    return (
      <div className="flex min-w-0 items-center gap-3">
        {logo}
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium text-headline">{p.title}</p>
          <p className="num truncate text-[13px] text-caption">
            {p.outcome} {formatCents(p.price)} · {formatQty(p.shares)} shares · avg {formatCents(p.avgPrice)}
          </p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex min-w-0 items-center gap-3">
      {logo}
      <div className="min-w-0">
        <p className="truncate text-[15px] font-medium text-headline">
          {row.p.asset}
          {row.p.network && <span className="font-normal text-caption"> · {row.p.network}</span>}
        </p>
        <p className="num truncate text-[13px] text-caption">{formatQty(row.p.amount)} held</p>
      </div>
    </div>
  )
}

function RowPnl({ row }: { row: Row }) {
  // Wallet coins have profit only where Nansen knows what they cost.
  if (row.kind === 'spot' && (row.p.pnlUsd === undefined || !row.p.costUsd))
    return <span className="hidden text-right text-[13px] text-dim md:block">—</span>
  const pnl = row.kind === 'perp' ? row.p.unrealizedPnlUsd : (row.p.pnlUsd ?? 0)
  const pct =
    row.kind === 'perp'
      ? row.p.returnOnMargin
      : row.kind === 'bet'
        ? row.p.pnlPct
        : (row.p.pnlUsd ?? 0) / (row.p.costUsd || 1)
  return (
    <span
      className={cn(
        'num block text-[13px] font-medium md:text-right md:text-[15px]',
        pnl >= 0 ? 'text-up' : 'text-down',
      )}
    >
      {signedMoney(pnl)}
      <span className="hidden text-[12px] font-normal opacity-80 lg:inline"> {signedPercent(pct, 1)}</span>
    </span>
  )
}

function RowRisk({ row }: { row: Row }) {
  let text: string | null = null
  let urgent = false
  if (row.kind === 'perp' && row.p.liquidationDistancePct !== null) {
    text = `${row.p.liquidationDistancePct.toFixed(0)}% from liquidation`
    urgent = row.p.liquidationDistancePct < RISK.warnLiqDistancePct
  } else if (row.kind === 'bet') {
    text = row.p.redeemable ? 'Won' : endsLabel(row.p.endsAt)
  }
  return (
    <span
      className={cn(
        'hidden text-right text-[13px] md:block',
        urgent ? 'font-medium text-warn' : 'text-caption',
      )}
    >
      {urgent && <span className="sr-only">At risk: </span>}
      {text ?? '—'}
    </span>
  )
}

/** The full story of one holding. Desktop: a side sheet; phones: a bottom sheet. */
function DetailPanel({
  row,
  onClose,
  readOnly,
}: {
  row: Row | null
  onClose: () => void
  readOnly: boolean
}) {
  const desktop = useMediaQuery('(min-width: 768px)')
  const title = row
    ? row.kind === 'perp'
      ? `${row.p.symbol} ${row.p.side} ${row.p.leverage}x`
      : row.kind === 'bet'
        ? row.p.title
        : row.p.network
          ? `${row.p.asset} on ${row.p.network}`
          : row.p.asset
    : ''
  const description = row
    ? `${VENUES[row.conn.venue].name} · ${modeTagFor(row.conn.venue, row.conn.mode)}`
    : ''
  const body = row ? <Detail row={row} readOnly={readOnly} /> : null

  if (desktop) {
    return (
      <Sheet open={row !== null} onOpenChange={(o) => !o && onClose()}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto border-edge bg-panel p-0 sm:max-w-[460px]"
        >
          <div className="border-b border-edge p-6 pr-16">
            <SheetTitle className="text-[22px] leading-tight font-bold text-headline">{title}</SheetTitle>
            <SheetDescription className="mt-1 text-sm text-caption">{description}</SheetDescription>
          </div>
          <div className="p-6">{body}</div>
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Drawer open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <DrawerContent className="max-h-[90dvh] rounded-t-[20px] border-none bg-panel">
        <div className="flex items-start justify-between gap-3 border-b border-edge px-5 pt-2 pb-4">
          <div className="min-w-0">
            <DrawerTitle className="text-[20px] leading-tight font-bold text-headline">{title}</DrawerTitle>
            <DrawerDescription className="mt-1 text-sm text-caption">{description}</DrawerDescription>
          </div>
          <DrawerClose
            aria-label="Close"
            className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] text-caption hover:bg-control hover:text-headline"
          >
            <X className="size-5" strokeWidth={1.75} aria-hidden />
          </DrawerClose>
        </div>
        <div className="overflow-y-auto px-5 pt-4 pb-[max(env(safe-area-inset-bottom),24px)]">{body}</div>
      </DrawerContent>
    </Drawer>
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
      <div className="h-40 animate-pulse rounded-[12px] bg-raised" role="status">
        <span className="sr-only">Loading {symbol}’s last 24 hours…</span>
      </div>
    )
  }
  const c = query.data?.context
  if (!query.data?.available || !c) return null
  const { perp, flow } = c
  return (
    <section aria-label={`${symbol} in the last 24 hours`}>
      <h3 className="text-sm font-semibold text-headline">Last 24 hours</h3>
      <dl className="mt-1">
        {perp && (
          <>
            <Fact
              label={perp.pressureUsd >= 0 ? 'Buyers led by' : 'Sellers led by'}
              tone={perp.pressureUsd >= 0 ? 'up' : 'down'}
            >
              {compactUsd(perp.pressureUsd)}
            </Fact>
            <Fact label="Traded">
              {compactUsd(perp.volumeUsd)} · {perp.traders.toLocaleString('en-US')} traders
            </Fact>
            <Fact label="Open interest">{compactUsd(perp.openInterestUsd)}</Fact>
            <Fact label="Funding">
              {perp.fundingAnnual >= 0 ? '+' : '−'}
              {Math.abs(perp.fundingAnnual * 100).toFixed(1)}% a year
            </Fact>
            {perp.priceChange !== null && (
              <Fact label="Price" tone={perp.priceChange >= 0 ? 'up' : 'down'}>
                {signedPercent(perp.priceChange, 1)}
              </Fact>
            )}
          </>
        )}
        {flow?.exchangeNetUsd ? (
          <Fact label={flow.exchangeNetUsd > 0 ? 'Into exchanges' : 'Out of exchanges'}>
            {compactUsd(flow.exchangeNetUsd)}
          </Fact>
        ) : null}
        {flow?.whaleNetUsd ? (
          <Fact label={flow.whaleNetUsd > 0 ? 'Whales added' : 'Whales cut'}>
            {compactUsd(flow.whaleNetUsd)}
          </Fact>
        ) : null}
      </dl>
      <p className="mt-2 text-[12px] text-dim">
        Hyperliquid’s market and on-chain money · updated {ago(c.asOf)}
      </p>
    </section>
  )
}

function Fact({
  label,
  children,
  tone,
}: {
  label: string
  children: ReactNode
  tone?: 'up' | 'down' | 'warn'
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-edge py-2.5">
      <dt className="text-sm text-caption">{label}</dt>
      <dd
        className={cn(
          'num text-right text-[15px] font-medium',
          tone === 'up'
            ? 'text-up'
            : tone === 'down'
              ? 'text-down'
              : tone === 'warn'
                ? 'text-warn'
                : 'text-headline',
        )}
      >
        {children}
      </dd>
    </div>
  )
}

function Detail({ row, readOnly }: { row: Row; readOnly: boolean }) {
  const actNote = readOnly ? (
    'This is a public account, shown read-only.'
  ) : row.conn.canTrade ? (
    'Close, add margin or set a stop from your glasses.'
  ) : (
    <>
      This login is read-only.{' '}
      <Link href={ROUTES.apps} className="font-medium text-command hover:underline">
        Turn on trading in Apps
      </Link>{' '}
      to act from your glasses.
    </>
  )

  if (row.kind === 'perp') {
    const p = row.p
    const urgent = p.liquidationDistancePct !== null && p.liquidationDistancePct < RISK.warnLiqDistancePct
    return (
      <div className="flex flex-col gap-5">
        <dl>
          <Fact label="Open PnL" tone={p.unrealizedPnlUsd >= 0 ? 'up' : 'down'}>
            {signedMoney(p.unrealizedPnlUsd)} ({signedPercent(p.returnOnMargin, 1)})
          </Fact>
          <Fact label="Size">
            {formatQty(p.size)} {p.symbol} · {money(Math.abs(p.size * p.markPrice))}
          </Fact>
          <Fact label="Entry">{formatUsdPrice(p.entryPrice)}</Fact>
          <Fact label="Mark">{formatUsdPrice(p.markPrice)}</Fact>
          <Fact label="Leverage">
            {p.leverage}x {p.marginMode}
          </Fact>
          <Fact label="Liquidation" tone={urgent ? 'warn' : undefined}>
            {p.liquidationPrice === null
              ? 'none'
              : `${formatUsdPrice(p.liquidationPrice)} · ${p.liquidationDistancePct?.toFixed(1)}% away`}
          </Fact>
          <Fact label="Stop">{p.stopPrice === null ? 'none set' : formatUsdPrice(p.stopPrice)}</Fact>
        </dl>
        <MarketContext symbol={p.symbol} />
        <p className="rounded-[12px] bg-raised p-3 text-sm text-caption">{actNote}</p>
      </div>
    )
  }
  if (row.kind === 'bet') {
    const p = row.p
    const url = p.slug ? `https://polymarket.com/market/${p.slug}` : 'https://polymarket.com/portfolio'
    return (
      <div className="flex flex-col gap-5">
        <dl>
          <Fact label="Outcome">{p.outcome}</Fact>
          <Fact label="Now">{formatCents(p.price)}</Fact>
          <Fact label="Average paid">{formatCents(p.avgPrice)}</Fact>
          <Fact label="Shares">{formatQty(p.shares)}</Fact>
          <Fact label="Worth">{money(p.valueUsd)}</Fact>
          <Fact label="PnL" tone={p.pnlUsd >= 0 ? 'up' : 'down'}>
            {signedMoney(p.pnlUsd)} ({signedPercent(p.pnlPct, 1)})
          </Fact>
          <Fact label="Ends">
            {p.redeemable ? 'Won: ready to redeem' : (endsLabel(p.endsAt) ?? 'No end date')}
          </Fact>
        </dl>
        <a
          href={p.redeemable ? 'https://polymarket.com/portfolio' : url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-command hover:underline"
        >
          {p.redeemable ? 'Redeem on Polymarket' : 'Open on Polymarket'}{' '}
          <ExternalLink className="size-3.5" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <p className="rounded-[12px] bg-raised p-3 text-sm text-caption">
          {readOnly
            ? 'This is a public account, shown read-only.'
            : p.canTrade
              ? 'Sell half, sell all or buy more from your glasses, with a read-back first.'
              : actNote}
        </p>
      </div>
    )
  }
  return (
    <dl>
      <Fact label="Amount">
        {formatQty(row.p.amount)} {row.p.asset}
      </Fact>
      <Fact label="Worth">{money(row.p.valueUsd)}</Fact>
      {row.p.costUsd !== undefined && row.p.pnlUsd !== undefined && (
        <>
          <Fact label="Cost (average paid)">{money(row.p.costUsd)}</Fact>
          <Fact label="Profit" tone={row.p.pnlUsd >= 0 ? 'up' : 'down'}>
            {signedMoney(row.p.pnlUsd)}
            {row.p.costUsd > 0 ? ` (${signedPercent(row.p.pnlUsd / row.p.costUsd, 1)})` : ''}
          </Fact>
        </>
      )}
    </dl>
  )
}
