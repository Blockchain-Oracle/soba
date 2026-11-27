'use client'

import { useConnections, useGlassesList, useTelegram, useWatchlist } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'

export type SetupStepId = 'glasses' | 'app' | 'watch' | 'telegram'

export interface SetupStep {
  id: SetupStepId
  label: string
  href: string
  done: boolean
}

/** The four things that make Sōba useful, in order. Unknown (still loading) counts as not done. */
export function useSetupSteps(): { steps: SetupStep[]; loading: boolean } {
  const connections = useConnections()
  const glasses = useGlassesList()
  const watchlist = useWatchlist()
  const telegram = useTelegram()
  const loading = connections.isPending || glasses.isPending || watchlist.isPending || telegram.isPending
  // Glasses first: Sōba is for the G2, everything else feeds the lens.
  const steps: SetupStep[] = [
    { id: 'glasses', label: 'Link your glasses', href: ROUTES.link, done: (glasses.data ?? []).length > 0 },
    {
      id: 'app',
      label: 'Connect an app',
      href: ROUTES.connect,
      done: (connections.data ?? []).some((c) => c.status === 'active' || c.status === 'error'),
    },
    {
      id: 'watch',
      label: 'Watch a coin',
      href: ROUTES.markets,
      done: (watchlist.data?.items ?? []).length > 0,
    },
  ]
  // Telegram only where its bot runs.
  if (telegram.data?.available) {
    steps.push({
      id: 'telegram',
      label: 'Connect Telegram',
      href: ROUTES.telegram,
      done: Boolean(telegram.data.linked),
    })
  }
  return { steps, loading }
}
