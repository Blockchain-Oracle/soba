'use client'

import { type Mode, VENUES, type VenueId } from '@soba/core'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AppMark, WorldPill } from '@/components/kit/app-mark'
import { PageLayout } from '@/components/kit/page-layout'
import { PositionsTable } from '@/components/overview/positions-table'
import { WalletPanel } from '@/components/swap/swap-page'
import { buttonClasses } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger, useTabParam } from '@/components/ui/tabs'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { useConnections, useMe, usePortfolio, useSetMode } from '@/lib/queries'
import { appName } from '@/lib/venues'
import { AppHeader } from './app-header'
import { type AppTab, countFor, TAB_LABEL, tabsFor } from './app-tabs'
import { ClaimTab, EarnTab } from './earn-claim-tabs'
import { HistoryTab } from './history-tab'
import { SettingsTab } from './settings-tab'

/**
 * The app isn't connected in the world you're viewing: say so, and offer the
 * one next step (switch to where it is connected, switch to Real when it has
 * no Practice, or connect it).
 */
function NotConnected({ venue }: { venue: VenueId }) {
  const mode = useMe().data?.viewMode ?? 'live'
  const setMode = useSetMode()
  const openConnect = useConnectDialog()
  const other: Mode = mode === 'live' ? 'test' : 'live'
  const elsewhere = (useConnections().data ?? []).some(
    (c) => c.venue === venue && c.mode === other && (c.status === 'active' || c.status === 'error'),
  )
  const noPractice = mode === 'test' && !VENUES[venue].test.available
  const switchTo = elsewhere || noPractice ? (noPractice ? 'live' : other) : null
  return (
    <div className="flex flex-col items-start gap-5 rounded-xl bg-surface p-6 shadow-sm">
      <AppMark venue={venue} size="lg" sub={VENUES[venue].blurb} />
      <div className="flex items-center gap-2">
        <WorldPill mode={mode} />
        <span className="text-sm text-muted-ink">
          {noPractice
            ? `${VENUES[venue].name} has no Demo`
            : elsewhere
              ? `Connected in ${MODE_NAME[other]}`
              : 'Not connected here yet'}
        </span>
      </div>
      {switchTo ? (
        <button
          type="button"
          onClick={() => setMode.mutate(switchTo)}
          disabled={setMode.isPending}
          className={buttonClasses('primary', 'md')}
        >
          Switch to {MODE_NAME[switchTo]}
        </button>
      ) : (
        <button type="button" onClick={() => openConnect(venue)} className={buttonClasses('primary', 'md')}>
          Connect {VENUES[venue].name}
        </button>
      )}
    </div>
  )
}

/**
 * A fix link from the lens, Telegram or the graph names the world its login
 * lives in (`?world=test`): the page switches there once, then drops it.
 */
function useWorldFromLink() {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const viewing = useMe().data?.viewMode
  const setMode = useSetMode()
  const world = params.get('world')
  useEffect(() => {
    if ((world !== 'live' && world !== 'test') || !viewing) return
    if (world !== viewing && !setMode.isPending) setMode.mutate(world)
    const rest = new URLSearchParams(params)
    rest.delete('world')
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false })
  }, [world, viewing, params, pathname, router, setMode])
}

/** One app's home (rule 3): its money, what it holds, its orders, its history and its settings. */
export function AppPage({ venue }: { venue: VenueId }) {
  const portfolio = usePortfolio('me')
  useWorldFromLink()
  const connection = portfolio.data?.connections.find((c) => c.venue === venue)
  const tabs = tabsFor(
    venue,
    portfolio.data?.connections.find((c) => c.venue === venue),
  )
  const [tab, setTab] = useTabParam<AppTab>(tabs)

  if (portfolio.isPending)
    return (
      <PageLayout>
        <Skeleton className="h-52 rounded-xl" />
        <Skeleton className="h-80 rounded-lg" />
      </PageLayout>
    )
  if (!connection)
    return (
      <PageLayout>
        <NotConnected venue={venue} />
      </PageLayout>
    )

  return (
    <PageLayout>
      <h1 className="sr-only">{appName(connection)}</h1>
      <AppHeader connection={connection} />
      <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-5">
        <TabsList aria-label={`${appName(connection)} sections`}>
          {tabs.map((t) => (
            <TabsTrigger key={t} value={t} count={countFor(t, connection)}>
              {TAB_LABEL[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="positions">
          <PositionsTable source="me" connectionId={connection.connectionId} only="perp" />
        </TabsContent>
        <TabsContent value="bets">
          <PositionsTable source="me" connectionId={connection.connectionId} only="bet" />
        </TabsContent>
        <TabsContent value="orders">
          <PositionsTable source="me" connectionId={connection.connectionId} only="orders" />
        </TabsContent>
        <TabsContent value="coins">
          <WalletPanel connectionId={connection.connectionId} />
        </TabsContent>
        <TabsContent value="wallet">
          <WalletPanel connectionId={connection.connectionId} />
        </TabsContent>
        <TabsContent value="earn">
          <EarnTab connection={connection} />
        </TabsContent>
        <TabsContent value="claim">
          <ClaimTab connection={connection} />
        </TabsContent>
        <TabsContent value="history">
          <HistoryTab connectionId={connection.connectionId} />
        </TabsContent>
        <TabsContent value="settings">
          <SettingsTab connection={connection} />
        </TabsContent>
      </Tabs>
    </PageLayout>
  )
}
