'use client'

import {
  FUND_LINKS,
  type FundRoute,
  type FundView,
  formatUsd,
  type TicketView,
  type TradeReceipt,
  type TradeRequest,
} from '@soba/core'
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronRight,
  ExternalLink,
  Gift,
  Loader2,
  QrCode,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { AppMark, WorldPill } from '@/components/kit/app-mark'
import { MoneyResult, TicketCard } from '@/components/kit/money-flow'
import { Refusal } from '@/components/swap/swap-parts'
import { Button, buttonClasses } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/lib/api'
import { useFundView, usePortfolio, usePrepareTrade, useWatchArrival } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { ExchangeAddress, HyperliquidDeposit, PolymarketAddress, WalletAddress } from './deposit-addresses'

type Step =
  | { k: 'routes' }
  | { k: 'route'; route: FundRoute }
  | { k: 'review'; ticket: TicketView }
  | { k: 'done'; receipt: TradeReceipt }

/** Cash where deposits land (free, spot cash, Funding): what an arrival raises. */
const cashOf = (view: FundView) => (view.free?.usd ?? 0) + view.elsewhere.reduce((sum, w) => sum + w.usd, 0)

const ICON: Record<FundRoute['kind'], ReactNode> = {
  'move-funding': <ArrowLeftRight />,
  'move-spot': <ArrowLeftRight />,
  'top-up': <Gift />,
  deposit: <QrCode />,
  'at-app': <ExternalLink />,
}

/**
 * Add money on one app (`36-money-readiness.md` §6), one task in one window:
 * where the money is now, the ways to get more there in this world (a move
 * inside the app, its practice top-up, a deposit address, or its own page),
 * then that route: a review that sends through the money flow, or an address
 * that Sōba watches until the money arrives.
 */
export default function AddMoneyFlow({
  connectionId,
  onClose,
}: {
  connectionId: string
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>({ k: 'routes' })
  const depositing = step.k === 'route' && step.route.kind === 'deposit'
  const fund = useFundView(connectionId, true, depositing)
  const connection = usePortfolio('me').data?.connections.find((c) => c.connectionId === connectionId)
  const prepare = usePrepareTrade()
  const [refusal, setRefusal] = useState<TradeReceipt | null>(null)

  if (fund.isPending)
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
      </div>
    )
  if (fund.isError || !fund.data)
    return (
      <p className="py-8 text-center text-sm text-body">
        {fund.error instanceof ApiError ? fund.error.message : 'Couldn’t read this app just now'}
      </p>
    )
  const view = fund.data

  const review = (request: TradeRequest) => {
    setRefusal(null)
    prepare.mutate(request, {
      onSuccess: (out) =>
        'ticket' in out ? setStep({ k: 'review', ticket: out.ticket }) : setRefusal(out.receipt),
      onError: (err) =>
        setRefusal({
          ok: false,
          title: view.app,
          headline: err instanceof ApiError ? err.message : 'Couldn’t check that',
        }),
    })
  }
  const choose = (route: FundRoute) => {
    if (route.kind === 'move-funding')
      review({ kind: 'fundMove', connectionId, coin: route.coin, amountUsd: route.amountUsd })
    else if (route.kind === 'move-spot')
      review({ kind: 'transfer', connectionId, to: 'perps', amountUsd: route.amountUsd })
    else if (route.kind === 'top-up') review({ kind: 'topUp', connectionId })
    else setStep({ k: 'route', route })
  }
  const back = () => {
    setRefusal(null)
    setStep({ k: 'routes' })
    void fund.refetch()
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <AppMark venue={view.venue as Parameters<typeof AppMark>[0]['venue']} size="md" />
        <WorldPill mode={view.world === 'Real' ? 'live' : 'test'} />
      </div>

      {step.k === 'routes' && (
        <>
          <WhereItIs view={view} />
          <div className="flex flex-col gap-2">
            {view.routes.length === 0 ? (
              <p className="rounded-xl bg-raised px-4 py-5 text-center text-sm text-body ring-1 ring-hairline ring-inset">
                {view.app} adds money in its own app
              </p>
            ) : (
              view.routes.map((route) => (
                <button
                  key={`${route.kind}:${route.title}`}
                  type="button"
                  onClick={() => choose(route)}
                  disabled={prepare.isPending}
                  className="group flex items-center gap-3 rounded-xl bg-raised px-4 py-3.5 text-left ring-1 ring-hairline ring-inset transition-colors hover:bg-control focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-control text-ink [&>svg]:size-4">
                    {ICON[route.kind]}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-medium text-ink">{route.title}</span>
                    <span className="text-xs text-muted-ink">{route.detail}</span>
                  </span>
                  {prepare.isPending && prepare.variables?.connectionId === connectionId ? (
                    <Loader2 className="size-4 animate-spin text-muted-ink" aria-hidden />
                  ) : (
                    <ChevronRight
                      className="size-4 text-muted-ink transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  )}
                </button>
              ))
            )}
          </div>
          {refusal && <Refusal receipt={refusal} />}
        </>
      )}

      {step.k === 'review' && (
        <TicketCard
          ticket={step.ticket}
          onDone={(receipt) => setStep({ k: 'done', receipt })}
          onCancel={back}
        />
      )}

      {step.k === 'done' && (
        <MoneyResult
          receipt={step.receipt}
          actions={
            <div className="flex gap-2">
              <Button variant="primary" size="sm" onClick={onClose}>
                Done
              </Button>
              <Button variant="secondary" size="sm" onClick={back}>
                Add more
              </Button>
            </div>
          }
        />
      )}

      {step.k === 'route' && (
        <div className="flex flex-col gap-4">
          <BackLink onClick={back} />
          <p className="text-md font-semibold text-ink">{step.route.title}</p>
          {step.route.kind === 'deposit' && (
            <>
              {step.route.source === 'exchange' && (
                <ExchangeAddress connectionId={connectionId} venue={view.venue} />
              )}
              {step.route.source === 'polymarket' && <PolymarketAddress connectionId={connectionId} />}
              {step.route.source === 'wallet' && <WalletAddress connection={connection} />}
              {step.route.source === 'hyperliquid' && (
                <HyperliquidDeposit
                  from={step.route.from}
                  minUsd={step.route.minUsd}
                  url={FUND_LINKS.hyperliquidDeposit}
                />
              )}
              <Watching connectionId={connectionId} view={view} onDone={onClose} />
            </>
          )}
          {step.route.kind === 'at-app' && (
            <AtApp route={step.route} onCheck={() => void fund.refetch()} checking={fund.isFetching} />
          )}
        </div>
      )}
    </div>
  )
}

/** Free where this app trades, and cash in its other wallets, with the readiness line when it isn't ready. */
function WhereItIs({ view }: { view: FundView }) {
  const rows = [
    ...(view.free ? [{ name: view.free.name, usd: view.free.usd, coin: view.free.coin, here: true }] : []),
    ...view.elsewhere.map((w) => ({ ...w, here: false })),
  ]
  const { readiness } = view
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-raised p-4 ring-1 ring-hairline ring-inset">
      {readiness.copy && (
        <p className="text-sm font-medium text-ink">
          {readiness.copy}
          {readiness.fixCopy && <span className="text-muted-ink"> · {readiness.fixCopy}</span>}
        </p>
      )}
      {rows.length > 0 ? (
        <dl className="flex flex-col gap-1.5">
          {rows.map((r) => (
            <div key={r.name} className="flex items-center justify-between gap-3 text-sm">
              <dt className="text-muted-ink">
                <span className="capitalize">{r.name}</span>
                {r.here && <span className="text-faint"> · where trades spend</span>}
              </dt>
              <dd className="num text-ink">
                {formatUsd(r.usd)} <span className="text-muted-ink">{r.coin}</span>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        view.totalUsd !== null && (
          <p className="num text-sm text-body">{formatUsd(view.totalUsd)} in this app</p>
        )
      )}
    </div>
  )
}

function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 self-start text-sm text-muted-ink hover:text-ink"
    >
      <ArrowLeft className="size-4" aria-hidden />
      All ways to add money
    </button>
  )
}

/** The app's own page, with its steps: Sōba can't move this money itself. */
function AtApp({
  route,
  onCheck,
  checking,
}: {
  route: Extract<FundRoute, { kind: 'at-app' }>
  onCheck: () => void
  checking: boolean
}) {
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3 rounded-xl bg-raised p-5 ring-1 ring-hairline ring-inset">
        {route.steps.map((step, i) => (
          <li key={step} className="flex items-start gap-3 text-sm text-body">
            <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-control text-xs text-ink">
              {i + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {route.url && (
          <a href={route.url} target="_blank" rel="noreferrer" className={buttonClasses('primary', 'md')}>
            Open {new URL(route.url).hostname.replace(/^www\./, '')}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
        <Button variant="secondary" size="md" onClick={onCheck} disabled={checking}>
          {checking ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Check again
        </Button>
      </div>
    </div>
  )
}

/**
 * While an address is on screen Sōba watches for the money (here every 15 s,
 * and on the server for 30 minutes, which also tells the glasses, Telegram
 * and the bell). An arrival shows in place.
 */
function Watching({
  connectionId,
  view,
  onDone,
}: {
  connectionId: string
  view: FundView
  onDone: () => void
}) {
  const watch = useWatchArrival()
  const baseline = useRef<number | null>(null)
  if (baseline.current === null) baseline.current = cashOf(view)
  // biome-ignore lint/correctness/useExhaustiveDependencies: start watching once per app shown.
  useEffect(() => {
    watch.mutate(connectionId)
  }, [connectionId])
  const added = cashOf(view) - baseline.current
  const arrived = added >= Math.max(1, baseline.current * 0.005)
  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-3 rounded-xl px-4 py-3 text-sm ring-1 ring-inset',
        arrived ? 'bg-up-soft text-ink ring-up/30' : 'bg-raised text-body ring-hairline',
      )}
    >
      {arrived ? (
        <>
          <Check className="size-4 shrink-0 text-up" aria-hidden />
          <span className="flex-1">
            Arrived · {formatUsd(added)} on {view.app}
          </span>
          <Button variant="primary" size="sm" onClick={onDone}>
            Done
          </Button>
        </>
      ) : (
        <>
          <span className="relative flex size-2.5 shrink-0" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-signal/60" />
            <span className="relative inline-flex size-2.5 rounded-full bg-signal" />
          </span>
          <span className="flex-1">
            Watching for it. You’ll hear when it lands, here and on your glasses.
          </span>
        </>
      )}
    </div>
  )
}
