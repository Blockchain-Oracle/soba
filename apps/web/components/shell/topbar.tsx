'use client'

import { Bell, Eye, EyeOff, LogOut, Search, Settings } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Popover } from 'radix-ui'
import { useEffect, useState } from 'react'
import { ModeSwitch } from '@/components/app/mode-switch'
import { LogoMark } from '@/components/brand/logo'
import { ChangePill, Money } from '@/components/kit/money'
import { usePrivacy } from '@/components/kit/privacy'
import { Button, buttonClasses } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { Tip } from '@/components/ui/tooltip'
import { accountLabel, initialOf } from '@/lib/account'
import { authClient } from '@/lib/auth-client'
import { ago, sumKnown } from '@/lib/format'
import { useActivity, useHistory, usePortfolio } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { useShell } from './shell-state'

const SEEN_KEY = 'soba.alertsSeenAt'

/** The search field in the top bar: opens the command menu (⌘K). */
function SearchTrigger() {
  const { setCommandOpen, source } = useShell()
  return (
    <>
      <button
        type="button"
        onClick={() => setCommandOpen(true)}
        className="hidden h-10 w-full max-w-[360px] items-center gap-2.5 rounded-md bg-control px-3 text-md text-faint ring-1 ring-hairline ring-inset transition-colors hover:bg-control-hover sm:flex"
      >
        <Search className="size-4" aria-hidden />
        <span className="truncate">{source === 'me' ? 'Search coins, apps & pages' : 'Search'}</span>
        <span className="ml-auto flex gap-0.5" aria-hidden>
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <Button
        variant="ghost"
        icon
        className="sm:hidden"
        aria-label="Search"
        onClick={() => setCommandOpen(true)}
      >
        <Search className="size-[18px]" strokeWidth={1.75} aria-hidden />
      </Button>
    </>
  )
}

/** Zentra's two balance blocks: everything you hold, and what is free to trade, each with its change. */
function Balances() {
  const { source } = useShell()
  const portfolio = usePortfolio(source)
  const history = useHistory(source, '1d')
  const total = portfolio.data?.totals.valueUsd ?? null
  // Apps still on their first read aren't $0: unknown until they answer.
  const free = portfolio.data ? sumKnown(portfolio.data.connections.map((c) => c.freeUsd)) : null
  const apps = portfolio.data?.totals.apps ?? 0
  if (!portfolio.data || apps === 0) return null
  return (
    <div className="hidden items-center gap-5 lg:flex">
      <div className="text-right">
        <div className="flex items-center justify-end gap-1.5">
          <Money value={total} className="text-md font-semibold text-ink" />
          <ChangePill value={history.data?.change.pct ?? null} size="xs" />
        </div>
        <p className="text-2xs text-muted-ink">Total · {apps === 1 ? '1 app' : `${apps} apps`}</p>
      </div>
      <div className="h-8 w-px bg-hairline" aria-hidden />
      <div className="text-right">
        <Money value={free} className="text-md font-semibold text-ink" />
        <p className="text-2xs text-muted-ink">Free to trade</p>
      </div>
    </div>
  )
}

function PrivacyButton() {
  const { hidden, toggle } = usePrivacy()
  return (
    <Tip label={hidden ? 'Show balances' : 'Hide balances'}>
      <Button
        variant="ghost"
        icon
        onClick={toggle}
        aria-label={hidden ? 'Show balances' : 'Hide balances'}
        aria-pressed={hidden}
      >
        {hidden ? (
          <EyeOff className="size-[18px]" strokeWidth={1.75} aria-hidden />
        ) : (
          <Eye className="size-[18px]" strokeWidth={1.75} aria-hidden />
        )}
      </Button>
    </Tip>
  )
}

/** The bell: the latest alerts, a dot for ones not seen yet, and the way to all of them. */
function AlertsMenu() {
  const alerts = useActivity('alerts', 8)
  const items = alerts.data?.pages[0]?.activity ?? []
  const [seenAt, setSeenAt] = useState<number>(Number.POSITIVE_INFINITY)
  useEffect(() => {
    try {
      setSeenAt(Number(localStorage.getItem(SEEN_KEY) ?? 0))
    } catch {
      setSeenAt(0)
    }
  }, [])
  const unseen = items.filter((a) => Date.parse(a.createdAt) > seenAt).length
  const markSeen = () => {
    const now = Date.now()
    setSeenAt(now)
    try {
      localStorage.setItem(SEEN_KEY, String(now))
    } catch {}
  }
  return (
    <Popover.Root onOpenChange={(open) => open && markSeen()}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={unseen ? `Alerts, ${unseen} new` : 'Alerts'}
          className={cn(buttonClasses('ghost', 'md', undefined, { icon: true }), 'relative')}
        >
          <Bell className="size-[18px]" strokeWidth={1.75} aria-hidden />
          {unseen > 0 && (
            <span
              aria-hidden
              className="absolute top-2 right-2 size-2 rounded-full bg-accent ring-2 ring-surface"
            />
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-[min(360px,calc(100vw-24px))] rounded-lg bg-surface p-2 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="flex items-center justify-between px-2 pt-1 pb-2">
            <p className="text-md font-semibold text-ink">Alerts</p>
            <Link href={ROUTES.shortcuts} className="text-xs font-medium text-accent-ink hover:underline">
              Shortcuts
            </Link>
          </div>
          {items.length === 0 ? (
            <p className="px-2 pt-2 pb-4 text-sm text-muted-ink">
              No alerts yet. Set them on coins and positions in Alerts.
            </p>
          ) : (
            <ul className="flex flex-col">
              {items.map((a) => (
                <li key={a.id} className="flex items-start gap-2.5 rounded-md px-2 py-2 hover:bg-raised">
                  <span
                    aria-hidden
                    className={cn(
                      'mt-1.5 size-1.5 shrink-0 rounded-full',
                      a.status === 'muted' ? 'bg-faint' : 'bg-accent',
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-ink">{a.summary}</p>
                    <p className="text-2xs text-muted-ink">
                      {ago(a.createdAt)}
                      {a.status === 'muted' ? ' · while muted' : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Link
            href={`${ROUTES.activity}?kind=alerts`}
            className={cn(buttonClasses('secondary', 'sm'), 'mt-1 w-full')}
          >
            See all in Activity
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function AccountMenu() {
  const router = useRouter()
  const { data: session } = authClient.useSession()
  if (!session) return null
  const name = accountLabel(session.user)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account"
        className="grid size-10 place-items-center rounded-full accent-fill text-md font-semibold shadow-xs"
      >
        {initialOf(session.user)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 rounded-lg border-0 bg-surface p-1.5 shadow-lg">
        <DropdownMenuLabel className="font-normal">
          <span className="text-xs text-muted-ink">Signed in</span>
          <p className="mt-0.5 truncate text-md font-medium text-ink">{name}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={ROUTES.settings}>
            <Settings aria-hidden /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            await authClient.signOut()
            router.replace(ROUTES.home)
          }}
        >
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The top bar (Zentra): search on the left, balances and the controls on the
 * right. On phones the logo leads and the balances move into the page.
 */
export function Topbar() {
  const { source } = useShell()
  const signedIn = source === 'me'
  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-3 border-b border-hairline bg-canvas/85 px-4 backdrop-blur-xl supports-[backdrop-filter]:bg-canvas/70 sm:px-6">
      <Link
        href={signedIn ? ROUTES.app : ROUTES.demo}
        className="flex items-center md:hidden"
        aria-label="Sōba home"
      >
        <LogoMark />
      </Link>
      <div className="flex min-w-0 flex-1 items-center">
        <SearchTrigger />
      </div>
      <div className="flex items-center gap-1 sm:gap-2">
        <Balances />
        <PrivacyButton />
        {signedIn ? (
          <>
            <ModeSwitch />
            <AlertsMenu />
            <AccountMenu />
          </>
        ) : (
          <Link href={ROUTES.signIn} className={buttonClasses('primary', 'sm')}>
            Use your own
          </Link>
        )}
      </div>
    </header>
  )
}
