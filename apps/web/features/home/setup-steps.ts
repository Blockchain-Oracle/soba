'use client'

import { VENUES } from '@soba/core'
import { useConnections, useGlassesList, usePortfolio, useTelegram, useWatchlist } from '@/lib/queries'
import { appRoute, ROUTES, settingsRoute } from '@/lib/routes'

type SetupStepId = 'glasses' | 'app' | 'money' | 'watch' | 'telegram'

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
  const portfolio = usePortfolio('me')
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
  ]
  // An app with no money where it trades (`36-` §7): its page says where it is, and Add money.
  const unfunded = portfolio.data?.connections.find((c) => c.money)
  if (unfunded)
    steps.push({
      id: 'money',
      label: `Add money to ${VENUES[unfunded.venue].name}`,
      href: appRoute(unfunded.venue),
      done: false,
    })
  steps.push({
    id: 'watch',
    label: 'Watch a coin',
    href: ROUTES.markets,
    done: (watchlist.data?.items ?? []).length > 0,
  })
  // Telegram only where its bot runs.
  if (telegram.data?.available) {
    steps.push({
      id: 'telegram',
      label: 'Connect Telegram',
      href: settingsRoute('telegram'),
      done: Boolean(telegram.data.linked),
    })
  }
  return { steps, loading }
}
