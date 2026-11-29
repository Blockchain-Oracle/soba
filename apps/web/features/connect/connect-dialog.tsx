'use client'

import {
  condition,
  type Mode,
  networkOf,
  supportsNetwork,
  VENUE_ORDER,
  VENUES,
  type VenueId,
} from '@soba/core'
import { Check, ChevronRight } from 'lucide-react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  createContext,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { toast } from 'sonner'
import { MODE_NAME } from '@/components/app/mode-switch'
import { WorldPill } from '@/components/kit/app-mark'
import { VenueLogo } from '@/components/kit/asset-icon'
import { buttonClasses } from '@/components/ui/button'
import { ResponsiveDialog } from '@/components/ui/responsive-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { authClient, isGuest } from '@/lib/auth-client'
import { useConnections, useMe, useSetMode } from '@/lib/queries'
import { appRoute, ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

const ConnectFlow = dynamic(() => import('./connect-flow'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-12 rounded-md" />
      <Skeleton className="h-28 rounded-md" />
    </div>
  ),
})

const KIND: Record<(typeof VENUES)[VenueId]['kind'], string> = {
  perps: 'Futures',
  prediction: 'Predictions',
  wallet: 'Wallet',
  exchange: 'Exchange',
}

type Opening = { venue: VenueId | null; mode: Mode | null }

const ConnectContext = createContext<((venue?: VenueId, mode?: Mode) => void) | null>(null)

/**
 * Open the connect dialog from anywhere ("+ Connect", an app's empty page, a
 * setup step). Without the signed-in shell (the demo), connecting starts with
 * signing in.
 */
export function useConnectDialog(): (venue?: VenueId, mode?: Mode) => void {
  const open = useContext(ConnectContext)
  const router = useRouter()
  return open ?? (() => router.push(ROUTES.signIn))
}

/**
 * The one place apps are connected (container rule: a modal, one task):
 * pick the app, then its own steps, and land on its page. A link with
 * `?connect=bybit&mode=test` opens it straight on that app.
 */
export function ConnectProvider({ children }: { children: ReactNode }) {
  const [opening, setOpening] = useState<Opening | null>(null)
  const openConnect = useCallback(
    (venue?: VenueId, mode?: Mode) => setOpening({ venue: venue ?? null, mode: mode ?? null }),
    [],
  )

  return (
    <ConnectContext.Provider value={openConnect}>
      {children}
      <Suspense fallback={null}>
        <ConnectFromLink onOpen={setOpening} />
      </Suspense>
      <ConnectDialog opening={opening} onChange={setOpening} />
    </ConnectContext.Provider>
  )
}

/** `?connect=bybit&mode=test` on any page opens the dialog on that app, then leaves the URL clean. */
function ConnectFromLink({ onOpen }: { onOpen: (o: Opening) => void }) {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const venue = params.get('connect')
  const mode = params.get('mode')
  useEffect(() => {
    const known = venue !== null && (VENUE_ORDER as string[]).includes(venue)
    if (!known && venue !== 'apps') return
    onOpen({
      venue: known ? (venue as VenueId) : null,
      mode: mode === 'live' || mode === 'test' ? mode : null,
    })
    const rest = new URLSearchParams(params)
    rest.delete('connect')
    rest.delete('mode')
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false })
  }, [venue, mode, params, pathname, router, onOpen])
  return null
}

function ConnectDialog({
  opening,
  onChange,
}: {
  opening: Opening | null
  onChange: (o: Opening | null) => void
}) {
  const router = useRouter()
  const world: Mode = useMe().data?.viewMode ?? 'live'
  const setMode = useSetMode()
  const venue = opening?.venue ?? null
  const mode = opening?.mode ?? world
  const info = venue ? VENUES[venue] : null
  const guest = isGuest(authClient.useSession().data?.user)
  // A demo account already has its apps: say so, and that their own keys need an account to last.
  const intro = guest
    ? 'Your demo account came with its apps connected. Your own need an account: sign up and the demo comes with you.'
    : 'Sōba can trade with your keys, never withdraw.'

  return (
    <ResponsiveDialog
      open={opening !== null}
      onOpenChange={(o) => !o && onChange(null)}
      wallets
      size="md"
      leading={venue ? <VenueLogo venue={venue} size="lg" /> : null}
      onBack={venue ? () => onChange({ venue: null, mode: opening?.mode ?? null }) : undefined}
      title={
        <span className="flex items-center gap-2">
          {info ? `Connect ${info.name}` : 'Connect an app'}
          <WorldPill mode={mode} />
        </span>
      }
      description={info ? info.blurb : intro}
    >
      {venue && guest ? (
        <SignUpToConnect venue={venue} mode={mode} />
      ) : venue ? (
        <ConnectFlow
          venue={venue}
          mode={mode}
          onDone={(filed) => {
            const landed = filed ?? mode
            onChange(null)
            // A key that turned out to be the other account type: show the world it landed in.
            if (landed !== world) setMode.mutate(landed)
            toast(
              `${VENUES[venue].name} connected · ${MODE_NAME[landed]}${landed !== world ? ' (switched)' : ''}`,
            )
            router.push(appRoute(venue))
          }}
        />
      ) : (
        <AppList
          world={mode}
          onPick={(id) => onChange({ venue: id, mode: opening?.mode ?? null })}
          onLeave={() => onChange(null)}
        />
      )}
    </ResponsiveDialog>
  )
}

/**
 * Every app, as Reown's wallet list does it: logo, name, what it is. Ones
 * already connected open their page; ones with no Demo say so and stay
 * dimmed (the graph's own words).
 */
function AppList({
  world,
  onPick,
  onLeave,
}: {
  world: Mode
  onPick: (v: VenueId) => void
  onLeave: () => void
}) {
  const connections = useConnections()
  const connected = useMemo(
    () =>
      new Set(
        (connections.data ?? [])
          .filter((c) => c.mode === world && (c.status === 'active' || c.status === 'error'))
          .map((c) => c.venue),
      ),
    [connections.data, world],
  )
  return (
    <ul className="-mx-2 flex flex-col">
      {VENUE_ORDER.map((id) => {
        const can = supportsNetwork(id, world)
        const sub = can ? KIND[VENUES[id].kind] : condition('practice-none', id, networkOf(world)).copy
        const row = (
          <>
            <VenueLogo venue={id} size="lg" />
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-md font-medium text-ink">{VENUES[id].name}</span>
              <span className="block truncate text-sm text-muted-ink">{sub}</span>
            </span>
          </>
        )
        const rowClass =
          'flex w-full items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-raised focus-visible:bg-raised'
        return (
          <li key={id}>
            {connected.has(id) ? (
              <Link href={appRoute(id)} onClick={onLeave} className={rowClass}>
                {row}
                <span className="flex shrink-0 items-center gap-1 text-sm text-muted-ink">
                  <Check className="size-3.5 text-up" aria-hidden />
                  Connected
                </span>
              </Link>
            ) : (
              <button
                type="button"
                disabled={!can}
                onClick={() => onPick(id)}
                className={cn(rowClass, 'disabled:pointer-events-none disabled:opacity-45')}
              >
                {row}
                <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * A demo account picked an app it doesn't have: connecting your own keys or
 * wallet needs an account (the server refuses it otherwise). Signing up keeps
 * the demo, and lands back on this app's connect step.
 */
function SignUpToConnect({ venue, mode }: { venue: VenueId; mode: Mode }) {
  const next = `${ROUTES.app}?connect=${venue}&mode=${mode}`
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-body">
        To connect your own {VENUES[venue].name}, sign up with Google, email or a wallet. This demo account,
        its glasses and its Telegram chat come with you.
      </p>
      <Link
        href={`${ROUTES.signIn}?next=${encodeURIComponent(next)}`}
        className={buttonClasses('primary', 'md', 'w-full')}
      >
        Sign up and keep the demo
      </Link>
    </div>
  )
}
