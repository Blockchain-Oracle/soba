'use client'

import type { VenueId } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { buttonClasses } from '@/components/ui/button'
import { api } from '@/lib/api'
import { ROUTES } from '@/lib/routes'
import { TRY_BUSY_KEY } from './start-try'

/** How often an open tab keeps the visitor's seat (it goes back after 12 minutes unused). */
const KEEP_MS = 5 * 60_000

/**
 * Above every page while a visitor is trying Sōba: one line saying
 * whose accounts these are, and the way to make it theirs. A live violet dot,
 * and a slow light along the edge, like the glasses' own.
 * Keeps the seat while the tab is open; a seat given back meanwhile is lent again.
 */
export function TryStrip() {
  const [busy, setBusy] = useState('')
  const client = useQueryClient()
  useEffect(() => {
    let waiting = ''
    try {
      waiting = sessionStorage.getItem(TRY_BUSY_KEY) ?? ''
    } catch {}
    setBusy(waiting)
    // Asking again lends a seat that has come back since; it also keeps the logins already lent.
    const lend = () =>
      api<{ busy: VenueId[] }>('/api/try/start', { method: 'POST' }).then(({ busy: still }) => {
        if (still.length) return
        waiting = ''
        setBusy('')
        try {
          sessionStorage.removeItem(TRY_BUSY_KEY)
        } catch {}
        void client.invalidateQueries()
      })
    const keep = () =>
      void (
        waiting
          ? lend()
          : api<{ held: boolean }>('/api/try/touch', { method: 'POST' }).then(({ held }) =>
              held ? null : lend(),
            )
      ).catch(() => {})
    keep()
    const timer = setInterval(keep, KEEP_MS)
    return () => clearInterval(timer)
  }, [client])
  return (
    <div className="try-glow relative overflow-hidden border-b border-practice/20">
      <span aria-hidden className="try-scan pointer-events-none absolute bottom-0 left-0 h-px" />
      <div className="relative mx-auto flex h-11 w-full max-w-[1440px] items-center gap-3 px-4 sm:px-6">
        <span aria-hidden className="relative flex size-2 shrink-0">
          <span className="try-ping absolute inset-0 rounded-full bg-practice" />
          <span className="relative size-2 rounded-full bg-practice" />
        </span>
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="font-medium text-ink">Trying Sōba</span>
          <span className="text-practice"> · Demo</span>
          <span className="text-muted-ink max-md:hidden">
            {' '}
            · a demo account set up for you, no real money
          </span>
          {busy && <span className="text-muted-ink max-lg:hidden"> · {busy} busy, back soon</span>}
        </p>
        <Link href={ROUTES.signIn} className={buttonClasses('primary', 'sm', 'shrink-0')}>
          Sign up free
        </Link>
      </div>
    </div>
  )
}
