'use client'

import { Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { buttonClasses } from '@/components/ui/button'
import { api } from '@/lib/api'
import { ROUTES } from '@/lib/routes'
import { TRY_BUSY_KEY } from './start-try'

/** How often an open tab keeps the visitor's seat (it goes back after half an hour unused). */
const KEEP_MS = 5 * 60_000

/**
 * Above every page while a visitor is trying Sōba (`37-` §4): what this is,
 * whose accounts these are, and the way to make it theirs. Keeps the seat
 * while the tab is open; a seat given back meanwhile is lent again.
 */
export function TryStrip() {
  const [busy, setBusy] = useState('')
  useEffect(() => {
    try {
      setBusy(sessionStorage.getItem(TRY_BUSY_KEY) ?? '')
    } catch {}
    const keep = () =>
      void api<{ held: boolean }>('/api/try/touch', { method: 'POST' })
        .then(({ held }) => (held ? null : api('/api/try/start', { method: 'POST' })))
        .catch(() => {})
    keep()
    const timer = setInterval(keep, KEEP_MS)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="border-b border-practice/30 bg-practice-soft">
      <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6">
        <span className="flex items-center gap-2 text-sm font-medium text-ink">
          <Sparkles className="size-4 text-practice" aria-hidden />
          Try · Practice
        </span>
        <span className="min-w-0 flex-1 text-sm text-body">
          Accounts Sōba lends you, every feature, no real money.
          {busy && <span className="text-muted-ink"> {busy} busy right now, back soon.</span>}
        </span>
        <Link href={ROUTES.signIn} className={buttonClasses('primary', 'sm')}>
          Sign up free
        </Link>
      </div>
    </div>
  )
}
