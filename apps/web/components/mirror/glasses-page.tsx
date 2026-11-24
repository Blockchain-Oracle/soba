'use client'

import NumberFlow from '@number-flow/react'
import { VENUES, type VenueId } from '@soba/core'
import { useQuery } from '@tanstack/react-query'
import Image from 'next/image'
import Link from 'next/link'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { PresenceChip, useMirror } from '@/components/mirror/glasses-mirror'
import { pillClasses } from '@/components/ui/command-button'
import { PriceWithDiff } from '@/components/ui/number-flow-trading'
import { api, type ConnectionDto } from '@/lib/api'
import { VENUE_LOGOS } from '@/lib/venues'

const GESTURES = [
  { gesture: 'Tap', does: 'Open a card · confirm' },
  { gesture: 'Double-tap', does: 'Back · cancel · exit' },
  { gesture: 'Swipe', does: 'Next or previous card' },
  { gesture: 'Tap, then hold', does: 'Menu: back to session, refresh' },
]

export function GlassesPage() {
  const { view, presence, summary } = useMirror()
  const connections = useQuery({
    queryKey: ['connections'],
    queryFn: () => api<{ connections: ConnectionDto[] }>('/api/connections').then((r) => r.connections),
  })
  const active = (connections.data ?? []).filter((c) => c.status === 'active')
  const live = presence === 'online' && summary !== null

  return (
    <div className="flex flex-col gap-14">
      <div className="flex flex-col gap-5">
        <PresenceChip presence={presence} />
        <h1 className="display max-w-[900px] text-[30px] sm:text-[52px]">
          {presence === 'online' ? (
            <>
              Your lens, live. <span className="dim">Swipe on your glasses and it moves here too.</span>
            </>
          ) : presence === 'offline' ? (
            <>
              Your glasses are resting. <span className="dim">Open Sōba in the Even app to go live.</span>
            </>
          ) : (
            <>
              Reaching your glasses… <span className="dim">This takes a second.</span>
            </>
          )}
        </h1>
      </div>

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.6fr)]">
        <GlassesDisplay
          view={view}
          flatSwitch
          empty={
            presence === 'offline'
              ? ['Open Sōba on your glasses', 'Even app → Sōba']
              : ['Waiting for your glasses…']
          }
          label={view ? 'Exactly what the wearer sees, live' : 'The last screen appears here'}
        />

        <div className="flex flex-col gap-10">
          <section aria-label="Session" className="ruled grid-cols-1">
            <div className="flex flex-col gap-3 p-5">
              <p className="eyebrow">Open PnL</p>
              {live ? (
                <PriceWithDiff
                  value={summary.pnlUsd}
                  diff={summary.valueUsd ? summary.pnlUsd / summary.valueUsd : 0}
                  className="text-[44px] leading-none tracking-[-0.03em]"
                  format={{
                    style: 'currency',
                    currency: 'USD',
                    signDisplay: 'exceptZero',
                    maximumFractionDigits: 2,
                  }}
                />
              ) : (
                <p className="text-[44px] leading-none tracking-[-0.03em] text-outline">—</p>
              )}
            </div>
            <div className="grid grid-cols-2">
              <div className="flex flex-col gap-3 border-r border-edge p-5">
                <p className="eyebrow">Positions</p>
                <p className="text-[28px] leading-none text-headline tabular-nums">
                  {live ? <NumberFlow value={summary.positions} /> : <span className="text-outline">—</span>}
                </p>
              </div>
              <div className="flex flex-col gap-3 p-5">
                <p className="eyebrow">Total value</p>
                <p className="text-[28px] leading-none text-headline tabular-nums">
                  {live && summary.valueUsd !== null ? (
                    <NumberFlow
                      value={summary.valueUsd}
                      format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                    />
                  ) : (
                    <span className="text-outline">—</span>
                  )}
                </p>
              </div>
            </div>
            {!live && (
              <p className="px-5 py-4 text-[14px] text-caption">
                Numbers go live while your glasses are open.
              </p>
            )}
          </section>

          <section aria-labelledby="gestures" className="flex flex-col gap-4">
            <p id="gestures" className="eyebrow">
              On the glasses or the ring
            </p>
            <dl className="ruled grid-cols-1">
              {GESTURES.map((g) => (
                <div key={g.gesture} className="flex items-baseline justify-between gap-4 px-4 py-3">
                  <dt className="font-mono text-[12px] uppercase text-headline">{g.gesture}</dt>
                  <dd className="text-right text-[14px] text-caption">{g.does}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>

      <section aria-labelledby="apps" className="flex flex-col gap-5 border-t border-edge pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p id="apps" className="eyebrow">
              On your lens
            </p>
            <p className="mt-3 text-[22px] tracking-[-0.03em] text-headline">
              {active.length === 0
                ? 'No apps connected yet.'
                : `${active.length} connection${active.length === 1 ? '' : 's'} feeding your session.`}
            </p>
          </div>
          <Link
            href="/app/connections"
            className={pillClasses(active.length ? 'secondary' : 'command', 'sm')}
          >
            {active.length ? 'Manage connections' : 'Connect your first app'}
          </Link>
        </div>
        {active.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {active.map((c) => {
              const venue = VENUES[c.venue as VenueId]
              const logo = VENUE_LOGOS[c.venue as VenueId]
              return (
                <li
                  key={c.id}
                  className="flex items-center gap-2.5 border border-edge bg-panel py-2 pr-4 pl-2"
                >
                  {logo && (
                    <Image src={logo} alt="" width={24} height={24} className="size-6 rounded-[5px]" />
                  )}
                  <span className="text-[15px] text-headline">{venue?.name ?? c.venue}</span>
                  <span className="eyebrow">{c.mode === 'test' ? venue?.test.label : 'Live'}</span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
