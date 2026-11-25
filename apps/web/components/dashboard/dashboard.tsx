'use client'

import { useState } from 'react'
import { type Source, useConnections, usePortfolio } from '@/lib/queries'
import { AppStrip } from './app-strip'
import { Holdings } from './holdings'
import { Performance } from './performance'
import { GetStarted, GlassesCard, OtherModeNote, RecentActivity } from './side-cards'

/**
 * Home (§R8), for your own account or the public demo: what it's worth and how
 * it moved, each app's health, everything held, and what the glasses show.
 */
export function Dashboard({ source }: { source: Source }) {
  const portfolio = usePortfolio(source)
  const [selected, setSelected] = useState<string | null>(null)
  const mine = source === 'me'

  if (mine)
    return (
      <>
        <h1 className="sr-only">Your portfolio</h1>
        <MyDashboard selected={selected} onSelect={setSelected} />
      </>
    )

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <h1 className="sr-only">Live demo portfolio</h1>
      <div className="flex min-w-0 flex-col gap-5">
        <Performance source={source} />
        <AppStrip source={source} selected={selected} onSelect={setSelected} />
        <Holdings source={source} connectionId={selected} onClearConnection={() => setSelected(null)} />
        {portfolio.isError && (
          <p className="text-sm text-down">The demo can’t be reached right now. It reconnects on its own.</p>
        )}
      </div>
      <aside className="flex flex-col gap-5">
        <GlassesCard />
      </aside>
    </div>
  )
}

function MyDashboard({
  selected,
  onSelect,
}: {
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  const portfolio = usePortfolio('me')
  const connections = useConnections()
  const mode = portfolio.data?.mode ?? 'live'
  const all = (connections.data ?? []).filter((c) => c.status === 'active' || c.status === 'error')
  const inMode = portfolio.data?.connections.length ?? 0
  const otherMode = all.filter((c) => c.mode !== mode).length

  // Nothing connected anywhere yet: the setup steps are the whole page.
  if (connections.data && all.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <GetStarted />
        <aside className="flex flex-col gap-5">
          <GlassesCard />
        </aside>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-5">
        {portfolio.data && inMode === 0 && otherMode > 0 ? (
          <OtherModeNote mode={mode} otherApps={otherMode} />
        ) : (
          <>
            <Performance source="me" />
            <AppStrip source="me" selected={selected} onSelect={onSelect} />
            <Holdings source="me" connectionId={selected} onClearConnection={() => onSelect(null)} />
          </>
        )}
      </div>
      <aside className="flex flex-col gap-5">
        <GlassesCard />
        <GetStarted compact />
        <RecentActivity />
      </aside>
    </div>
  )
}
