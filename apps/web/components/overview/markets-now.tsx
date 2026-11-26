'use client'

import Link from 'next/link'
import { AssetIcon } from '@/components/kit/asset-icon'
import { Sparkline } from '@/components/kit/sparkline'
import { Card, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { coinPrice, signedPercent } from '@/lib/format'
import { useMe, usePerps } from '@/lib/queries'
import { ROUTES, tradeRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'

/** How many coins a new account sees before connecting anything. */
const ROWS = 6

/**
 * The busiest Hyperliquid coins right now (the Markets list in miniature, ssych
 * ui's Market Watchlist rows): real prices for an account with nothing
 * connected yet, each one a click from its trade page.
 */
export function MarketsNow({ className }: { className?: string }) {
  const me = useMe()
  const mode = me.data?.viewMode ?? 'live'
  const perps = usePerps(mode)
  const rows = (perps.data ?? []).slice(0, ROWS)
  return (
    <Card padded={false} className={cn('overflow-hidden', className)} aria-labelledby="markets-now-title">
      <CardHeader
        id="markets-now-title"
        title="Markets now"
        description={`Busiest on Hyperliquid${mode === 'test' ? ' Testnet' : ''}`}
        action={
          <Link href={ROUTES.markets} className="text-sm font-medium text-accent-ink hover:underline">
            All markets
          </Link>
        }
        className="mb-1 px-5 pt-5"
      />
      {perps.isPending ? (
        <div className="flex flex-col gap-2 p-5">
          {Array.from({ length: ROWS }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      ) : (
        <ul>
          {rows.map((m) => {
            const up = (m.change24h ?? 0) >= 0
            return (
              <li key={m.symbol} className="border-t border-hairline first:border-0">
                <Link
                  href={tradeRoute(m.symbol)}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-2.5 transition-colors hover:bg-raised sm:grid-cols-[minmax(0,1fr)_88px_110px_72px]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <AssetIcon symbol={m.symbol} size="md" />
                    <span className="min-w-0">
                      <span className="block truncate text-md font-semibold text-ink">{m.symbol}</span>
                      <span className="block text-xs text-muted-ink">up to {m.maxLeverage}x</span>
                    </span>
                  </span>
                  <span className="flex justify-center max-sm:hidden">
                    {m.spark ? <Sparkline values={m.spark} width={80} height={28} /> : null}
                  </span>
                  <span className="num text-right text-md font-medium text-ink">
                    {coinPrice(m.price)}
                    <span className={cn('block text-xs sm:hidden', up ? 'text-up' : 'text-down')}>
                      {m.change24h === null ? '—' : signedPercent(m.change24h)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'num text-right text-sm font-medium max-sm:hidden',
                      up ? 'text-up' : 'text-down',
                    )}
                  >
                    {m.change24h === null ? '—' : signedPercent(m.change24h)}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
