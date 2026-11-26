'use client'

import { LayoutGrid } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { MODE_NAME, otherMode, ShowModeButton } from '@/components/app/mode-switch'
import { TryLens } from '@/components/glasses/try-lens'
import { QuickTrade } from '@/components/trade/quick-trade'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { ProductTour, type TourStep } from '@/components/ui/product-tour'
import { type Source, useConnections, usePortfolio } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { AppChips } from './app-chips'
import { GetStarted } from './get-started'
import { GlassesCard } from './glasses-card'
import { KpiStrip } from './kpi-strip'
import { MarketsNow } from './markets-now'
import { PerformanceCard } from './performance-card'
import { PositionsTable } from './positions-table'
import { QrCard } from './qr-card'
import { RecentActivity } from './recent-activity'
import { WatchlistCard } from './watchlist-card'

/** The page and its right rail (Zentra: workspace · rail), one column on smaller screens. */
export function WithRail({ rail, children }: { rail: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
      <aside aria-label="At a glance" className="flex flex-col gap-5">
        {rail}
      </aside>
    </div>
  )
}

/**
 * A new account: the glasses come first. On the left, a lens you can play
 * with right now (the G2's own navigator on the demo account); on the right,
 * the four steps to make it yours, each with its action inside. Under them,
 * live markets, so the page is useful before anything is connected.
 */
const TOUR_SEEN_KEY = 'soba.tourSeen'

/** The first visit's walkthrough: the lens, the setup, then where each part of Sōba lives. */
const TOUR: TourStep[] = [
  {
    target: '[data-tour="lens"]',
    title: 'This is your G2’s screen',
    content:
      'Swipe, tap and ask, exactly like on the glasses. It runs on a demo account until yours is linked.',
  },
  {
    target: '[data-tour="setup"]',
    title: 'Make it yours',
    content: 'Link your glasses first, then connect an app. Each step does its job right here.',
  },
  {
    target: '[data-tour="nav-glasses"]',
    title: 'Glasses',
    content: 'Link your G2 and choose what one tap does.',
  },
  {
    target: '[data-tour="nav-apps"]',
    title: 'Apps',
    content: 'Hyperliquid, Polymarket, Bybit and more. Start on a test network, no real money.',
  },
  {
    target: '[data-tour="nav-alerts"]',
    title: 'Alerts',
    content: 'What your glasses tell you about: liquidation, big moves, fills and the coins you watch.',
  },
  {
    target: '[data-tour="nav-telegram"]',
    title: 'Telegram',
    content: 'Forward a trading call to the Sōba bot and it lands on your lens, ready to copy.',
  },
  {
    target: '[data-tour="ask"]',
    title: 'Ask Sōba',
    content: 'Ask about your accounts here, or hold the temple and say it.',
  },
]

function NewAccount() {
  const [touring, setTouring] = useState(false)
  // First visit: the tour starts by itself, once.
  useEffect(() => {
    try {
      if (localStorage.getItem(TOUR_SEEN_KEY) !== '1') setTouring(true)
    } catch {
      // No storage (private window): no automatic tour; the button still works.
    }
  }, [])
  const closeTour = () => {
    setTouring(false)
    try {
      localStorage.setItem(TOUR_SEEN_KEY, '1')
    } catch {}
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Card aria-labelledby="try-title" data-tour="lens">
          <CardHeader
            id="try-title"
            title="Your glasses, right here"
            description="Swipe, tap and ask, the way you will on the G2."
            action={
              <Button variant="ghost" size="sm" onClick={() => setTouring(true)}>
                Show me around
              </Button>
            }
            className="mb-3"
          />
          <TryLens />
        </Card>
        <GetStarted data-tour="setup" />
      </div>
      <ProductTour steps={TOUR} open={touring} onClose={closeTour} />
      <MarketsNow />
    </div>
  )
}

function Workspace({ source }: { source: Source }) {
  const [selected, setSelected] = useState<string | null>(null)
  const portfolio = usePortfolio(source)
  return (
    <>
      <KpiStrip source={source} />
      <PerformanceCard source={source} />
      <AppChips source={source} selected={selected} onSelect={setSelected} />
      <PositionsTable source={source} connectionId={selected} onClearConnection={() => setSelected(null)} />
      {portfolio.isError && (
        <InlineAlert tone="error">Numbers can’t be read right now. They come back on their own.</InlineAlert>
      )}
    </>
  )
}

/**
 * Overview (Zentra's dashboard): the numbers that matter, performance, every
 * position and holding; in the rail, the glasses, the watchlist and the next QR job.
 */
export function Overview({ source }: { source: Source }) {
  if (source === 'demo') {
    return (
      <>
        <h1 className="sr-only">Live demo portfolio</h1>
        <WithRail rail={<GlassesCard />}>
          <Workspace source="demo" />
        </WithRail>
      </>
    )
  }
  return <MyOverview />
}

function MyOverview() {
  const portfolio = usePortfolio('me')
  const connections = useConnections()
  const mode = portfolio.data?.mode ?? 'live'
  const all = (connections.data ?? []).filter((c) => c.status === 'active' || c.status === 'error')
  const inMode = portfolio.data?.connections.length ?? 0
  const inOther = all.filter((c) => c.mode !== mode).length
  const rail = (
    <>
      <QuickTrade />
      <GlassesCard />
      <WatchlistCard />
      <QrCard />
    </>
  )
  if (connections.data && all.length === 0) {
    return (
      <>
        <h1 className="sr-only">Welcome to Sōba</h1>
        <NewAccount />
      </>
    )
  }
  return (
    <>
      <h1 className="sr-only">Overview</h1>
      <WithRail rail={rail}>
        {portfolio.data && inMode === 0 && inOther > 0 ? (
          <Card>
            <EmptyState
              icon={LayoutGrid}
              title={`No ${MODE_NAME[mode]} apps yet`}
              body={`You have ${inOther} in ${MODE_NAME[otherMode(mode)]}.`}
              action={
                <>
                  <ShowModeButton mode={otherMode(mode)} variant="primary" />
                  <Link href={ROUTES.apps} className={buttonClasses('secondary', 'sm')}>
                    Connect a {MODE_NAME[mode]} login
                  </Link>
                </>
              }
            />
          </Card>
        ) : (
          <Workspace source="me" />
        )}
        {all.length > 0 && <RecentActivity />}
      </WithRail>
    </>
  )
}
