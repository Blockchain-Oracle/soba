'use client'

import { type ConnectionHealth, VENUES } from '@soba/core'
import Link from 'next/link'
import { VenueLogo } from '@/components/kit/asset-icon'
import { Money } from '@/components/kit/money'
import { type DotTone, StatusDot } from '@/components/ui/status-dot'
import { Tip } from '@/components/ui/tooltip'
import { type Source, usePortfolio } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

const DOT: Record<ConnectionHealth, DotTone> = {
  live: 'live',
  connecting: 'connecting',
  stale: 'stale',
  error: 'error',
}
const WORD: Record<ConnectionHealth, string> = {
  live: 'Live',
  connecting: 'Connecting',
  stale: 'Not updating',
  error: 'Not working',
}

/**
 * Each connected app as a chip: its value and health. Pressing one narrows the
 * table to it; one that isn't working says why and links to the fix.
 */
export function AppChips({
  source,
  selected,
  onSelect,
}: {
  source: Source
  selected: string | null
  onSelect: (id: string | null) => void
}) {
  const portfolio = usePortfolio(source)
  const connections = portfolio.data?.connections ?? []
  if (connections.length < 2 && !connections.some((c) => c.health === 'error')) return null
  return (
    <ul aria-label="Your apps" className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1">
      {connections.map((c) => {
        const active = selected === c.connectionId
        const chip = (
          <button
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? null : c.connectionId)}
            className={cn(
              'flex h-11 shrink-0 items-center gap-2.5 rounded-md px-3 text-left shadow-sm transition-colors',
              active ? 'bg-accent-soft ring-1 ring-accent ring-inset' : 'bg-surface hover:bg-raised',
            )}
          >
            <VenueLogo venue={c.venue} size="sm" />
            <span className="text-sm font-medium text-ink">{VENUES[c.venue].name}</span>
            <Money value={c.valueUsd} compact className="text-sm text-body" />
            <StatusDot tone={DOT[c.health]} pulse={c.health === 'connecting'} />
            <span className="sr-only">{WORD[c.health]}</span>
          </button>
        )
        if (c.health !== 'error' || !c.lastError) return <li key={c.connectionId}>{chip}</li>
        return (
          <li key={c.connectionId} className="flex shrink-0 items-center gap-1">
            <Tip label={c.lastError}>{chip}</Tip>
            <Link href={ROUTES.connect} className="px-1 text-xs font-medium text-down hover:underline">
              Fix
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
