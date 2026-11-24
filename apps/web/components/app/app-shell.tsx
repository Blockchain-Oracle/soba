'use client'

import type { GlassView } from '@soba/core'
import { Activity, Glasses, LogOut, Plug, QrCode } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { SignIn } from '@/components/auth/sign-in'
import { Logo } from '@/components/brand/logo'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { NavBar, type NavItem } from '@/components/ui/tubelight-navbar'
import { authClient } from '@/lib/auth-client'

const NAV: NavItem[] = [
  { name: 'Glasses', url: '/app', icon: Glasses },
  { name: 'Connections', url: '/app/connections', icon: Plug },
  { name: 'Activity', url: '/app/activity', icon: Activity },
]

/** What the glasses show before the wearer signs in. */
const SIGNED_OUT_VIEW: GlassView = {
  headerLeft: 'Sōba',
  headerRight: '',
  body: [
    { text: 'Sign in on your phone', tone: 'bright' },
    { text: 'to see your session here', tone: 'normal' },
  ],
  hint: 'usesoba.xyz',
  freshness: 'live',
}

/** The signed-in frame: sticky bar, tubelight tabs (bottom tab bar on phones), account menu. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, isPending } = authClient.useSession()
  const email = session?.user.email ?? ''
  const shownEmail = email.endsWith('@telegram.invalid') ? 'Telegram account' : email
  const initial = (session?.user.name || shownEmail || '?').trim().charAt(0).toUpperCase()

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-edge bg-canvas/85 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-[1376px] items-center justify-between gap-6 px-5 md:px-8">
          <Logo href={session ? '/app' : '/'} />
          {session && <NavBar items={NAV} className="max-md:hidden" />}
          {session ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex size-9 items-center justify-center rounded-full border border-edge text-sm text-headline transition-colors hover:border-outline"
                aria-label="Account"
              >
                {initial}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 rounded-none border-edge bg-panel">
                <DropdownMenuLabel className="font-normal">
                  <span className="eyebrow">Signed in</span>
                  <p className="mt-2 truncate text-sm text-headline">{shownEmail}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/link">
                    <QrCode aria-hidden /> Link another pair of glasses
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={async () => {
                    await authClient.signOut()
                    router.refresh()
                  }}
                >
                  <LogOut aria-hidden /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <span />
          )}
        </div>
      </header>

      {session && <NavBar items={NAV} className="md:hidden" />}

      <main className="mx-auto w-full max-w-[1376px] flex-1 px-5 pt-10 pb-32 md:px-8 md:pt-16 md:pb-24">
        {isPending ? (
          <div role="status" aria-label="Loading" className="flex flex-col gap-6">
            <div className="h-12 w-2/3 animate-pulse bg-band" />
            <div className="aspect-[2/1] w-full max-w-[880px] animate-pulse bg-band" />
          </div>
        ) : session ? (
          children
        ) : (
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className="flex max-w-[440px] flex-col gap-10">
              <div className="flex flex-col gap-4">
                <span className="eyebrow">Sōba account</span>
                <h1 className="display text-[40px] md:text-[56px]">
                  Sign in. <span className="dim">Your session is one tap away.</span>
                </h1>
              </div>
              <SignIn callbackPath={pathname} />
            </div>
            <GlassesDisplay
              view={SIGNED_OUT_VIEW}
              label="What your glasses show until you sign in"
              className="max-lg:hidden"
            />
          </div>
        )}
      </main>
    </div>
  )
}
