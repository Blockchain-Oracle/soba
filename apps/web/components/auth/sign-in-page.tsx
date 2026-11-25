'use client'

import type { GlassView } from '@soba/core'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect } from 'react'
import { SignInCard } from '@/components/auth/sign-in-card'
import { Logo } from '@/components/brand/logo'
import { Lens } from '@/components/lens/lens'
import { WalletProvider } from '@/components/providers/wallet-provider'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { authClient } from '@/lib/auth-client'
import { ROUTES } from '@/lib/routes'

/** What a pair of glasses shows right after you sign in, before any app is connected. */
const FIRST_VIEW: GlassView = {
  headerLeft: 'Soba',
  headerRight: '',
  body: [
    { text: 'Hi there', tone: 'bright' },
    { text: 'No apps connected yet', tone: 'normal' },
    { text: 'Connect one at usesoba.xyz', tone: 'dim' },
  ],
  hint: '1/3 · swipe for more',
  freshness: 'live',
}

/** Only paths inside the site are allowed as a return address. */
function safeNext(next: string | null): string {
  return next?.startsWith('/') && !next.startsWith('//') ? next : ROUTES.app
}

export function SignInPage() {
  const router = useRouter()
  const params = useSearchParams()
  const next = safeNext(params.get('next'))
  const { data: session } = authClient.useSession()
  const done = useCallback(() => router.replace(next), [router, next])

  useEffect(() => {
    if (session) router.replace(next)
  }, [session, next, router])

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="mx-auto flex h-16 w-full max-w-[1284px] items-center justify-between px-4">
        <Logo />
        <ThemeToggle />
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="outline-none mx-auto grid w-full max-w-[1284px] flex-1 grid-cols-1 items-center gap-10 px-4 pb-16 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-16"
      >
        <div className="mx-auto w-full max-w-[420px] lg:mx-0">
          <h1 className="text-heading text-headline">Sign in to Sōba</h1>
          <p className="text-support mt-2 text-caption">New or returning, you sign in the same way.</p>
          <div className="mt-8">
            <WalletProvider>
              <SignInCard returnTo={next} onSignedIn={done} />
            </WalletProvider>
          </div>
          <p className="mt-8 text-sm text-caption">
            Just looking?{' '}
            <Link href={ROUTES.demo} className="font-medium text-command hover:underline">
              Try the live demo
            </Link>{' '}
            first. No account needed.
          </p>
        </div>
        <div className="stage hidden flex-col justify-center gap-4 rounded-[32px] p-10 lg:flex">
          <p className="text-[18px] text-lens">On your glasses</p>
          <Lens view={FIRST_VIEW} bare />
          <p className="max-w-[460px] text-[15px] text-on-stage-dim">
            Connect an app and this fills with your positions and bets. Glasses are optional: the website
            works on its own.
          </p>
        </div>
      </main>
    </div>
  )
}
