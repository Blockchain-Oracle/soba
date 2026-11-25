'use client'

import { Activity, Bell, Glasses, Home, LayoutGrid, LogOut, Send, Settings } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { type ReactNode, useEffect } from 'react'
import { Logo } from '@/components/brand/logo'
import { NansenCredit } from '@/components/nansen-credit'
import { CommandButton } from '@/components/ui/command-button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { authClient } from '@/lib/auth-client'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { LiveProvider } from './live'
import { ModeSwitch } from './mode-switch'

/** How often a page that lost Sōba asks again. */
const SESSION_RETRY_MS = 5_000

const NAV = [
  { href: ROUTES.app, label: 'Home', icon: Home },
  { href: ROUTES.apps, label: 'Apps', icon: LayoutGrid },
  { href: ROUTES.alerts, label: 'Alerts', icon: Bell },
  { href: ROUTES.telegram, label: 'Telegram', icon: Send },
  { href: ROUTES.activity, label: 'Activity', icon: Activity },
  { href: ROUTES.glasses, label: 'Glasses', icon: Glasses },
  { href: ROUTES.settings, label: 'Settings', icon: Settings },
] as const

function isActive(pathname: string, href: string): boolean {
  return href === ROUTES.app ? pathname === href : pathname.startsWith(href)
}

/** How a signed-in person is named in the menu: email, or what they signed in with. */
export function accountLabel(user: { name?: string | null; email: string }): string {
  if (user.email.endsWith('@telegram.invalid')) return user.name || 'Telegram account'
  if (user.email.includes('.placeholder.invalid') || user.email.endsWith('.invalid'))
    return user.name || 'Wallet'
  return user.email
}

/**
 * The signed-in frame (§R5): header with the seven destinations, the Live /
 * Practice switch, theme and account; a bottom tab bar on phones. Signed-out
 * visitors are sent to sign in and brought back here afterwards.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, isPending, error, refetch } = authClient.useSession()
  // Only a server that answers "no session" sends you to sign in; an unreachable one doesn't sign you out.
  const unreachable = !session && Boolean(error)

  useEffect(() => {
    if (!isPending && !session && !error)
      router.replace(`${ROUTES.signIn}?next=${encodeURIComponent(pathname)}`)
  }, [isPending, session, error, pathname, router])

  // While Sōba can't be reached, keep asking, so the page comes back by itself.
  useEffect(() => {
    if (!unreachable) return
    const timer = setInterval(() => void refetch(), SESSION_RETRY_MS)
    return () => clearInterval(timer)
  }, [unreachable, refetch])

  const name = session ? accountLabel(session.user) : ''
  const initial = (session?.user.name || name || '?').replace(/^0x/, '').trim().charAt(0).toUpperCase()

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-0 z-40 border-b border-edge bg-panel/85 backdrop-blur-xl supports-[backdrop-filter]:bg-panel/70">
        <div className="mx-auto flex h-16 max-w-[1284px] items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-6">
            <Logo href={ROUTES.app} />
            <nav aria-label="Main" className="flex items-center gap-1 max-md:hidden">
              {NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? 'page' : undefined}
                  className={cn(
                    'rounded-[10px] px-3 py-2 text-sm font-medium transition-colors duration-150',
                    isActive(pathname, item.href)
                      ? 'bg-control text-headline'
                      : 'text-caption hover:bg-control hover:text-headline',
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-1.5">
            {session && <ModeSwitch />}
            <ThemeToggle className="max-sm:hidden" />
            {session && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="touch-target flex size-9 items-center justify-center rounded-[12px] bg-control text-sm font-semibold text-headline transition-colors hover:bg-control-hover"
                  aria-label="Account"
                >
                  {initial}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 rounded-[14px] border-edge bg-panel p-1.5">
                  <DropdownMenuLabel className="font-normal">
                    <span className="text-[13px] text-caption">Signed in</span>
                    <p className="mt-0.5 truncate text-sm font-medium text-headline">{name}</p>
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
            )}
          </div>
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1284px] flex-1 px-4 pt-6 pb-28 outline-none sm:pt-10 md:pb-20"
      >
        {session ? (
          <LiveProvider source="me">
            {children}
            <NansenCredit />
          </LiveProvider>
        ) : unreachable ? (
          <div role="alert" className="panel flex flex-col items-center gap-4 p-10 text-center">
            <div>
              <p className="text-[17px] font-semibold text-headline">Sōba can’t be reached right now</p>
              <p className="mt-1 text-sm text-caption">
                Your accounts are untouched. This page comes back by itself.
              </p>
            </div>
            <CommandButton size="sm" variant="secondary" onClick={() => void refetch()}>
              Try again
            </CommandButton>
          </div>
        ) : (
          <div role="status" className="flex flex-col gap-5">
            <span className="sr-only">Loading…</span>
            <div className="h-10 w-56 animate-pulse rounded-[12px] bg-control" />
            <div className="h-[320px] animate-pulse rounded-[20px] bg-control" />
          </div>
        )}
      </main>

      {session && (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-7 border-t border-edge bg-panel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
        >
          {NAV.map((item) => {
            const active = isActive(pathname, item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-medium max-[359px]:text-[10px]',
                  active ? 'text-headline' : 'text-dim',
                )}
              >
                <item.icon className="size-5" strokeWidth={active ? 2.2 : 1.75} aria-hidden />
                {item.label}
              </Link>
            )
          })}
        </nav>
      )}
    </div>
  )
}
