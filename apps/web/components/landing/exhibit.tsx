'use client'

import NumberFlow from '@number-flow/react'
import type { Portfolio, Position, PredictionPosition } from '@soba/core'
import { cardView, formatCents, formatUsdPrice } from '@soba/glass-format'
import Image from 'next/image'
import Link from 'next/link'
import { Lens } from '@/components/lens/lens'
import { buttonClasses } from '@/components/ui/command-button'
import { signedMoney } from '@/lib/format'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'
import { useDemoFeed } from './demo-feed'

const USD = { style: 'currency', currency: 'USD', maximumFractionDigits: 0 } as const

type Row =
  | { kind: 'perp'; key: string; size: number; p: Position }
  | { kind: 'bet'; key: string; size: number; p: PredictionPosition }

/** The biggest holdings across apps, perps and bets together. */
function topRows(portfolio: Portfolio, count: number): Row[] {
  const rows: Row[] = portfolio.connections.flatMap((c) => [
    ...c.positions.map((p) => ({
      kind: 'perp' as const,
      key: `${p.connectionId}:${p.instrument}:${p.side}`,
      size: Math.abs(p.size * p.markPrice),
      p,
    })),
    ...c.predictions.map((p) => ({
      kind: 'bet' as const,
      key: `${p.connectionId}:${p.tokenId}`,
      size: p.valueUsd,
      p,
    })),
  ])
  return rows.sort((a, b) => b.size - a.size).slice(0, count)
}

/**
 * "One glance, the whole picture": the lens and the website side by side,
 * showing the same live account. The glasses carry the one line that matters;
 * the website carries everything behind it.
 */
export function Exhibit() {
  const { portfolio, cards } = useDemoFeed()
  const session = cards.find((c) => c.kind === 'session')
  // A fixed clock (the card's own time) so the server and browser draw the same text.
  const view = session ? cardView(session, { now: session.asOf ?? 0, connected: true }) : null
  const rows = portfolio ? topRows(portfolio, 4) : []

  return (
    <section aria-labelledby="exhibit-title" className="mx-auto max-w-[1284px] px-4 pt-24 sm:pt-28">
      <div className="mx-auto max-w-[828px] text-center">
        <h2 id="exhibit-title" className="text-heading-lg text-headline">
          One glance, the whole picture
        </h2>
        <p className="text-lead mt-3 text-caption">
          The glasses show the one thing that matters now. The website shows everything behind it.
        </p>
      </div>

      <div className="panel mt-10 grid grid-cols-1 overflow-hidden md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="force-dark flex flex-col justify-center gap-4 p-5 [background:var(--soba-stage)] sm:p-8">
          <p className="text-sm text-on-stage-dim">On your glasses</p>
          <Lens view={view} empty={['Loading the live demo…']} />
        </div>

        <div className="flex flex-col gap-6 p-5 sm:p-8">
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-sm text-caption">On the website</p>
            <Link
              href={ROUTES.demo}
              className="touch-target text-sm font-medium text-command hover:underline"
            >
              Try the live demo →
            </Link>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div>
              <p className="text-sm text-caption">Total value</p>
              <p className="num text-[36px] leading-tight font-bold tracking-[-0.02em] text-headline sm:text-[44px]">
                {portfolio?.totals.valueUsd != null ? (
                  <NumberFlow value={portfolio.totals.valueUsd} format={USD} locales="en-US" />
                ) : (
                  '—'
                )}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-sm text-caption">Open PnL</p>
              <p
                className={cn(
                  'num text-[20px] font-semibold',
                  (portfolio?.totals.pnlUsd ?? 0) >= 0 ? 'text-up' : 'text-down',
                )}
              >
                {portfolio ? signedMoney(portfolio.totals.pnlUsd) : '—'}
              </p>
            </div>
          </div>

          <ul className="flex flex-col">
            {rows.map((row) => (
              <li key={row.key} className="flex items-center gap-3 border-t border-edge py-3">
                <Image
                  src={VENUE_LOGOS[row.p.venue]}
                  alt=""
                  className="size-7 shrink-0 rounded-[8px]"
                  width={28}
                  height={28}
                />
                <div className="min-w-0 flex-1">
                  {row.kind === 'perp' ? (
                    <>
                      <p className="truncate text-[15px] font-medium text-headline">
                        {row.p.symbol} {row.p.side} {row.p.leverage}x
                      </p>
                      <p className="num text-[13px] text-caption">
                        mark {formatUsdPrice(row.p.markPrice)}
                        {row.p.liquidationDistancePct != null &&
                          ` · ${row.p.liquidationDistancePct.toFixed(0)}% from liquidation`}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="truncate text-[15px] font-medium text-headline">{row.p.title}</p>
                      <p className="num text-[13px] text-caption">
                        {row.p.outcome} {formatCents(row.p.price)} · avg {formatCents(row.p.avgPrice)}
                      </p>
                    </>
                  )}
                </div>
                <p
                  className={cn(
                    'num shrink-0 text-[15px] font-medium',
                    (row.kind === 'perp' ? row.p.unrealizedPnlUsd : row.p.pnlUsd) >= 0
                      ? 'text-up'
                      : 'text-down',
                  )}
                >
                  {signedMoney(row.kind === 'perp' ? row.p.unrealizedPnlUsd : row.p.pnlUsd)}
                </p>
              </li>
            ))}
            {rows.length === 0 && (
              <li className="border-t border-edge py-6 text-center text-sm text-caption">
                Loading the live demo…
              </li>
            )}
          </ul>
        </div>
      </div>
      <p className="mt-3 text-center text-[13px] text-dim">
        Public accounts, shown read-only. Not financial advice.
      </p>
      <div className="mt-6 flex justify-center">
        <Link href={ROUTES.demo} className={buttonClasses('soft')}>
          Try the live demo
        </Link>
      </div>
    </section>
  )
}
