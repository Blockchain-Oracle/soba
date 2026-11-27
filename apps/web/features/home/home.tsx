'use client'

import { ChartCandlestick, Plus } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { PageLayout, SectionHeader } from '@/components/kit/page-layout'
import { GlassesCard } from '@/components/overview/glasses-card'
import { WatchlistCard } from '@/components/overview/watchlist-card'
import { Skeleton } from '@/components/ui/skeleton'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { authClient, isGuest } from '@/lib/auth-client'
import { usePortfolio } from '@/lib/queries'
import { DEFAULT_TRADE_COIN, tradeRoute } from '@/lib/routes'
import { AskCard } from './ask-card'
import { FirstRun } from './first-run'
import { NeedsYou } from './needs-you'
import { Total } from './total'
import { YourApps } from './your-apps'

/** One large, plain action tile (Wealthsimple's "Add an account"). */
const TILE =
  'flex flex-col items-center justify-center gap-2 rounded-lg bg-surface px-6 py-5 text-md font-medium text-ink shadow-sm transition-colors hover:bg-raised max-sm:py-4'

/** One of Home's two big starts: a place (link) or a dialog (button). */
function Tile({
  href,
  onClick,
  icon,
  label,
}: {
  href?: string
  onClick?: () => void
  icon: ReactNode
  label: string
}) {
  const inner = (
    <>
      <span className="text-muted-ink [&>svg]:size-5">{icon}</span>
      {label}
    </>
  )
  return href ? (
    <Link href={href} className={TILE}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={TILE}>
      {inner}
    </button>
  )
}

/**
 * Home: how you're doing across every app, what needs you, and each app one
 * tap away (D1). The glasses' live lens sits beside it: Sōba's own surface.
 */
export function Home() {
  const portfolio = usePortfolio('me')
  const openConnect = useConnectDialog()
  const connections = portfolio.data?.connections ?? []
  const hasApps = connections.length > 0
  // Trying Sōba: the lent apps are set up already; linking glasses and Telegram come with signing up.
  const trying = isGuest(authClient.useSession().data?.user)

  return (
    <PageLayout
      rail={
        <>
          <GlassesCard />
          <AskCard connections={connections} />
          <WatchlistCard />
        </>
      }
    >
      <Total />
      <NeedsYou connections={connections} />
      <div className="grid grid-cols-2 gap-3">
        {/* With no app yet, New trade starts where trading starts: connecting one (bug 54). */}
        {hasApps ? (
          <Tile href={tradeRoute(DEFAULT_TRADE_COIN)} icon={<ChartCandlestick />} label="New trade" />
        ) : (
          <Tile onClick={() => openConnect()} icon={<ChartCandlestick />} label="New trade" />
        )}
        <Tile onClick={() => openConnect()} icon={<Plus />} label="Connect an app" />
      </div>
      {!trying && !hasApps && !portfolio.isPending ? <FirstRun /> : null}
      <section aria-labelledby="your-apps" className="flex flex-col gap-3">
        <SectionHeader title={<span id="your-apps">Your apps</span>} />
        {portfolio.isPending ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-17 rounded-lg" />
            ))}
          </div>
        ) : hasApps ? (
          <YourApps connections={connections} />
        ) : (
          <p className="rounded-lg bg-surface px-4 py-6 text-center text-sm text-muted-ink shadow-sm">
            No apps here yet. Connect one to see it, and your glasses, come alive.
          </p>
        )}
      </section>
      {!trying && hasApps ? <FirstRun /> : null}
    </PageLayout>
  )
}
