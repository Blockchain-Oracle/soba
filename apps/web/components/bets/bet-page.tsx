'use client'

import {
  BET_CHART_RANGES,
  type BetChartRange,
  type BetEvent,
  type BetMarket,
  type PredictionPosition,
} from '@soba/core'
import { ArrowLeft, ExternalLink, SearchX } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Money } from '@/components/kit/money'
import { OrderList } from '@/components/kit/order-list'
import { TradeActions } from '@/components/kit/trade-actions'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/lib/api'
import { compactMoney, signedPercent } from '@/lib/format'
import { useBetEvent, useBetHistories, usePortfolio } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { BetChart, type BetLine, LINE_TOKENS } from './bet-chart'
import { buyPrice, cents, chance, endsLabel, isYesNo, marketName } from './bet-format'
import { BetImage } from './bet-image'
import { BetTicket } from './bet-ticket'
import { ClaimButton } from './claim-lazy'

const RANGE_LABEL: Record<BetChartRange, string> = { '1d': '1D', '1w': '1W', '1m': '1M', all: 'All' }
/** Lines one chart draws at most (the likeliest outcomes, and always the one picked). */
const CHART_LINES = 4

/** The chart card: chance over time for the event's leading outcomes, with a legend that follows the pointer. */
function ChanceChart({ event, picked }: { event: BetEvent; picked: BetMarket }) {
  const [range, setRange] = useState<BetChartRange>('1w')
  const [hover, setHover] = useState<Record<string, number> | null>(null)
  const shown = useMemo(() => {
    const top = event.markets.slice(0, CHART_LINES)
    return top.some((m) => m.id === picked.id) ? top : [...top.slice(0, CHART_LINES - 1), picked]
  }, [event.markets, picked])
  const histories = useBetHistories(
    shown.map((m) => m.outcomes[0]!.tokenId),
    range,
  )
  const lines: BetLine[] = shown.map((m, i) => ({ key: m.id, points: histories[i]?.data, color: i }))
  const failed = histories.some((h) => h.isError)
  const many = event.markets.length > 1
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="Lines">
          {shown.map((m, i) => (
            <li key={m.id} className="flex items-center gap-1.5 text-sm">
              <span
                aria-hidden
                className="size-2.5 rounded-full"
                style={{ background: `var(${LINE_TOKENS[i % LINE_TOKENS.length]})` }}
              />
              <span className="max-w-[16ch] truncate text-body">
                {many ? marketName(event, m) : m.outcomes[0]!.name}
              </span>
              <span className="num font-semibold text-ink">
                {chance(hover?.[m.id] ?? m.outcomes[0]!.price)}
              </span>
            </li>
          ))}
        </ul>
        <SegmentedControl
          size="sm"
          equalWidth
          label="Range"
          value={range}
          onChange={(v) => setRange(v as BetChartRange)}
          options={BET_CHART_RANGES.map((r) => ({ value: r, label: RANGE_LABEL[r] }))}
        />
      </div>
      {failed ? (
        <InlineAlert tone="error">Polymarket’s price history can’t be read right now.</InlineAlert>
      ) : (
        <BetChart
          lines={lines}
          intraday={range === '1d' || range === '1w'}
          onHover={setHover}
          label={`Chance over ${RANGE_LABEL[range]} for ${event.title}`}
          className="h-[300px]"
        />
      )}
    </Card>
  )
}

/** Every open market of a many-outcome event: its chance, its move today, and Yes / No into the ticket. */
function Outcomes({
  event,
  pickedToken,
  onPick,
}: {
  event: BetEvent
  pickedToken: string
  onPick: (tokenId: string) => void
}) {
  return (
    <Card padded={false} className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-hairline px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold text-ink">Outcomes</h2>
        <span className="text-xs text-muted-ink">Chance</span>
      </div>
      <ul>
        {event.markets.map((m) => {
          const [yes, no] = m.outcomes
          if (!yes || !no) return null
          const picked = m.outcomes.some((o) => o.tokenId === pickedToken)
          return (
            <li
              key={m.id}
              className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-hairline px-4 py-3 last:border-b-0 sm:flex-nowrap sm:px-5',
                picked && 'bg-raised',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-md font-medium text-ink">{marketName(event, m)}</span>
                <span className="num block text-xs text-muted-ink">{compactMoney(m.volume24hUsd)} today</span>
              </span>
              <span className="num flex w-20 shrink-0 flex-col items-end">
                <span className="text-lg font-semibold text-ink">{chance(yes.price)}</span>
                {m.change24h !== null && Math.abs(m.change24h) >= 0.005 && (
                  <span className={cn('text-xs', m.change24h >= 0 ? 'text-up' : 'text-down')}>
                    {signedPercent(m.change24h, 0).replace('%', '')}
                  </span>
                )}
              </span>
              <span className="grid w-full shrink-0 grid-cols-2 gap-1.5 sm:w-[184px]">
                {[yes, no].map((o, i) => (
                  <button
                    key={o.tokenId}
                    type="button"
                    disabled={!m.acceptingOrders}
                    aria-pressed={o.tokenId === pickedToken}
                    onClick={() => onPick(o.tokenId)}
                    className={cn(
                      'num h-9 rounded-md text-sm font-medium transition-colors disabled:opacity-50',
                      i === 0
                        ? 'bg-up-soft text-up hover:bg-up/15'
                        : 'bg-down-soft text-down hover:bg-down/15',
                      o.tokenId === pickedToken && (i === 0 ? 'ring-2 ring-up' : 'ring-2 ring-down'),
                    )}
                  >
                    {isYesNo(m) ? o.name : o.name.split(' ').slice(-1)[0]} {cents(buyPrice(o))}
                  </button>
                ))}
              </span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

/** Your holdings and waiting bets in this event, with Claim for the won ones. */
function YourBets({ event }: { event: BetEvent }) {
  const portfolio = usePortfolio('me')
  const conns = (portfolio.data?.connections ?? []).filter((c) => c.venue === 'polymarket')
  const conditions = new Set(event.markets.map((m) => m.conditionId))
  const held: { conn: (typeof conns)[number]; p: PredictionPosition }[] = conns.flatMap((conn) =>
    conn.predictions
      .filter((p) => p.eventSlug === event.slug || conditions.has(p.conditionId))
      .map((p) => ({ conn, p })),
  )
  const waiting = conns.flatMap((c) => c.orders.filter((o) => o.bet?.slug === event.slug))
  if (!held.length && !waiting.length) return null
  return (
    <Card>
      <CardHeader title="Your bets here" />
      {held.length > 0 && (
        <ul className="flex flex-col">
          {held.map(({ conn, p }) => (
            <li
              key={`${p.connectionId}:${p.tokenId}`}
              className="flex flex-wrap items-center gap-3 border-b border-hairline py-3 last:border-b-0"
            >
              <Badge tone={p.redeemable ? 'up' : 'neutral'}>
                {p.redeemable ? `Won · ${p.outcome}` : p.outcome}
              </Badge>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-body">{p.title}</span>
                <span className="num block text-xs text-muted-ink">
                  {p.shares.toLocaleString('en-US', { maximumFractionDigits: 2 })} shares · paid{' '}
                  {cents(p.avgPrice)}
                </span>
              </span>
              <span className="num flex flex-col items-end text-sm">
                <Money value={p.valueUsd} />
                <span className={cn('text-xs', p.pnlUsd >= 0 ? 'text-up' : 'text-down')}>
                  <Money value={p.pnlUsd} signed />
                </span>
              </span>
              {p.redeemable ? (
                <ClaimButton positions={[p]} className="w-full sm:w-auto" />
              ) : (
                <TradeActions conn={conn} target={{ kind: 'bet', p }} readOnly={false} />
              )}
            </li>
          ))}
        </ul>
      )}
      {waiting.length > 0 && (
        <div className={cn(held.length > 0 && 'mt-4')}>
          <p className="mb-1 text-xs font-medium tracking-[0.06em] text-muted-ink uppercase">
            Waiting to fill
          </p>
          <OrderList orders={waiting} connections={conns} />
        </div>
      )}
    </Card>
  )
}

/**
 * One Polymarket event (plan R4-4): its picture and question, the chance over
 * time, every outcome with Yes / No, the bet ticket beside them, your bets
 * here (claim the won ones, cancel the waiting ones), and how it resolves.
 * Odds refresh every 10 seconds while the page is open.
 */
export function BetPage({ slug }: { slug: string }) {
  const event = useBetEvent(slug)
  const portfolio = usePortfolio('me')
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const pickedParam = params.get('outcome')

  const data = event.data
  const picked = useMemo(() => {
    if (!data) return null
    const market =
      data.markets.find((m) => m.outcomes.some((o) => o.tokenId === pickedParam)) ?? data.markets[0]!
    const outcome = market.outcomes.find((o) => o.tokenId === pickedParam) ?? market.outcomes[0]!
    return { market, tokenId: outcome.tokenId }
  }, [data, pickedParam])
  const pick = (tokenId: string) => router.replace(`${pathname}?outcome=${tokenId}`, { scroll: false })
  const polymarketConns = (portfolio.data?.connections ?? []).filter((c) => c.venue === 'polymarket')

  if (event.isPending)
    return (
      <Loading label="Loading the bet" className="flex flex-col gap-4">
        <Skeleton className="h-16 w-2/3" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-[380px] rounded-lg" />
          <Skeleton className="h-[480px] rounded-lg" />
        </div>
      </Loading>
    )
  if (event.isError || !data || !picked)
    return (
      <EmptyState
        icon={SearchX}
        title={
          event.error instanceof ApiError && event.error.status === 404
            ? 'This bet has closed or moved'
            : 'Polymarket can’t be reached right now'
        }
        body="Open bets are on Markets."
        action={
          <Link href={ROUTES.bets} className="font-medium text-accent-ink hover:underline">
            See open bets
          </Link>
        }
      />
    )

  const ends = endsLabel(
    data.endsAt,
    data.markets.some((m) => m.acceptingOrders),
  )
  const single = data.markets.length === 1
  return (
    <>
      <Link
        href={ROUTES.bets}
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-ink hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden /> Bets
      </Link>
      <header className="mb-5 flex items-start gap-4">
        <BetImage src={data.image} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl leading-tight font-semibold tracking-[-0.01em] text-ink sm:text-2xl">
            {data.title}
          </h1>
          <p className="num mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-ink">
            <span>{compactMoney(data.volume24hUsd)} traded today</span>
            {ends && (
              <>
                <span aria-hidden>·</span>
                <span>{ends}</span>
              </>
            )}
            <span aria-hidden>·</span>
            <a
              href={`https://polymarket.com/event/${data.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-ink hover:underline"
            >
              Polymarket <ExternalLink className="size-3" aria-hidden />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </p>
        </div>
        {single && isYesNo(picked.market) && (
          <span className="hidden shrink-0 flex-col items-end sm:flex">
            <span className="num text-3xl leading-none font-semibold text-ink">
              {chance(picked.market.outcomes[0]!.price)}
            </span>
            <span className="text-xs text-muted-ink">chance</span>
          </span>
        )}
      </header>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <ChanceChart event={data} picked={picked.market} />
          {/* On a phone the ticket comes right after the chart. */}
          <BetTicket
            className="lg:hidden"
            event={data}
            market={picked.market}
            tokenId={picked.tokenId}
            onPick={pick}
            connections={polymarketConns}
          />
          {!single && <Outcomes event={data} pickedToken={picked.tokenId} onPick={pick} />}
          <YourBets event={data} />
          {data.rules && (
            <Card>
              <CardHeader title="How it’s decided" />
              <p className="text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-line text-body">
                {data.rules}
              </p>
            </Card>
          )}
        </div>
        <BetTicket
          className="sticky top-20 max-lg:hidden"
          event={data}
          market={picked.market}
          tokenId={picked.tokenId}
          onPick={pick}
          connections={polymarketConns}
        />
      </div>
    </>
  )
}
