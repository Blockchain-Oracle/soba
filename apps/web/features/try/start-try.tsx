'use client'

import { VENUES, type VenueId } from '@soba/core'
import { Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { buttonClasses } from '@/components/ui/button'
import { api } from '@/lib/api'
import { authClient, isGuest } from '@/lib/auth-client'
import { ROUTES } from '@/lib/routes'

interface TryStatus {
  apps: { venue: VenueId; connectionId: string }[]
  busy: VenueId[]
  until: number
}

/** Where a busy app's name was, for the next page to say. */
export const TRY_BUSY_KEY = 'soba.try.busy'

/**
 * Try (`37-try-and-first-run.md`): a visitor with nothing set up becomes a
 * guest, gets Sōba's practice accounts lent to them, and lands in the real
 * app. A signed-in member goes to their own Home: their accounts have Practice.
 */
export function StartTry() {
  const router = useRouter()
  const session = authClient.useSession()
  const [refused, setRefused] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (session.isPending || started.current) return
    if (session.data && !isGuest(session.data.user)) {
      router.replace(ROUTES.app)
      return
    }
    started.current = true
    void (async () => {
      if (!session.data) {
        const { error } = await authClient.signIn.anonymous()
        if (error) {
          setRefused(error.message ?? 'Try can’t open right now. Come back in a few minutes.')
          return
        }
      }
      try {
        const status = await api<TryStatus>('/api/try/start', { method: 'POST' })
        try {
          sessionStorage.setItem(TRY_BUSY_KEY, status.busy.map((v) => VENUES[v].name).join(', '))
        } catch {}
        router.replace(ROUTES.app)
      } catch (err) {
        setRefused(err instanceof Error ? err.message : 'Try can’t open right now.')
      }
    })()
  }, [session.isPending, session.data, router])

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      {refused ? (
        <>
          <h1 className="text-xl font-semibold text-ink">Not right now</h1>
          <p className="text-md text-muted-ink">{refused}</p>
          <Link href={ROUTES.signIn} className={buttonClasses('primary', 'md')}>
            Sign up free
          </Link>
        </>
      ) : (
        <>
          <Loader2 className="size-6 animate-spin text-muted-ink" aria-hidden />
          <h1 className="text-lg font-semibold text-ink">Opening Sōba</h1>
          <p className="text-sm text-muted-ink">
            Lending you practice accounts: nothing to set up, no real money.
          </p>
        </>
      )}
    </main>
  )
}
