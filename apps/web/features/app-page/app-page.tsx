'use client'

import { VENUES, type VenueId } from '@soba/core'
import { AppMark, WorldPill } from '@/components/kit/app-mark'
import { PageLayout } from '@/components/kit/page-layout'
import { PositionsTable } from '@/components/overview/positions-table'
import { WalletPanel } from '@/components/swap/swap-page'
import { buttonClasses } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger, useTabParam } from '@/components/ui/tabs'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { useMe, usePortfolio, useSetMode } from '@/lib/queries'
import { AppHeader } from './app-header'
import { type AppTab, countFor, TAB_LABEL, tabsFor } from './app-tabs'
import { HistoryTab } from './history-tab'
import { SettingsTab } from './settings-tab'

/** The app isn't connected in the world you're viewing: say so, and offer the one next step. */
function NotConnected({ venue }: { venue: VenueId }) {
  const mode = useMe().data?.viewMode ?? 'live'
  const setMode = useSetMode()
  const openConnect = useConnectDialog()
  const noPractice = mode === 'test' && !VENUES[venue].test.available
  return (
    <div className="flex flex-col items-start gap-5 rounded-xl bg-surface p-6 shadow-sm">
      <AppMark venue={venue} size="lg" sub={VENUES[venue].blurb} />
      <div className="flex items-center gap-2">
        <WorldPill mode={mode} />
        <span className="text-sm text-muted-ink">
          {noPractice ? `${VENUES[venue].name} has no Practice` : 'Not connected here yet'}
        </span>
      </div>
      {noPractice ? (
        <button
          type="button"
          onClick={() => setMode.mutate('live')}
          disabled={setMode.isPending}
          className={buttonClasses('primary', 'md')}
        >
          Switch to Real
        </button>
      ) : (
        <button type="button" onClick={() => openConnect(venue)} className={buttonClasses('primary', 'md')}>
          Connect {VENUES[venue].name}
        </button>
      )}
    </div>
  )
}

/** One app's home (rule 3): its money, what it holds, its orders, its history and its settings. */
export function AppPage({ venue }: { venue: VenueId }) {
  const portfolio = usePortfolio('me')
  const connection = portfolio.data?.connections.find((c) => c.venue === venue)
  const tabs = tabsFor(venue)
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
      <h1 className="sr-only">{VENUES[venue].name}</h1>
      <AppHeader connection={connection} />
      <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-5">
        <TabsList aria-label={`${VENUES[venue].name} sections`}>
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
