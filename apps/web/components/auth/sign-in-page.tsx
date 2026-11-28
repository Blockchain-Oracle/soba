'use client'

import { ArrowRight, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect } from 'react'
import { SignInCard } from '@/components/auth/sign-in-card'
import { Logo } from '@/components/brand/logo'
import { StoreGallery } from '@/components/get/store-gallery'
import { WalletProvider } from '@/components/providers/wallet-provider'
import { ThemeToggle } from '@/components/theme-toggle'
import { authClient, isGuest } from '@/lib/auth-client'
import { ROUTES } from '@/lib/routes'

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
  // A sandbox guest is here to sign up: signing in links the two, and their shortcuts come along.
  const guest = isGuest(session?.user)

  useEffect(() => {
    if (session && !guest) router.replace(next)
  }, [session, guest, next, router])

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="mx-auto flex h-16 w-full max-w-[1284px] items-center justify-between px-4">
        <Logo />
        <ThemeToggle />
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="outline-none mx-auto grid w-full max-w-[1284px] flex-1 grid-cols-1 items-center gap-10 px-4 pb-16 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-20"
      >
        <div className="mx-auto w-full max-w-[420px] lg:mx-0">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
            {guest ? 'Keep what you built' : 'Sign in to Sōba'}
          </h1>
          <p className="mt-2 text-md text-muted-ink">
            {guest
              ? 'Sign up and the shortcuts you made while trying come with you.'
              : 'Your trading, on your Even G2. New or returning, same way in.'}
          </p>
          <div className="mt-8">
            <WalletProvider>
              <SignInCard returnTo={next} onSignedIn={done} />
            </WalletProvider>
          </div>
          {/* Trying first is a real choice, not a footnote (`37-`). */}
          {!guest && (
            <Link
              href={ROUTES.try}
              className="group mt-6 flex items-center gap-3 rounded-lg bg-surface p-4 shadow-sm ring-1 ring-hairline transition-shadow ring-inset hover:shadow-md"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-accent-soft text-accent-ink">
                <Sparkles className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-md font-semibold text-ink">Try it first</span>
                <span className="block text-sm text-muted-ink">
                  Practice accounts Sōba lends you. No sign-up.
                </span>
              </span>
              <ArrowRight
                className="size-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
                aria-hidden
              />
            </Link>
          )}
        </div>
        {/* What the lens shows once you're in: the store's own screens, playing. */}
        <div className="max-lg:hidden">
          <p className="mb-4 text-sm font-medium text-muted-ink">On your lens, once you’re in</p>
          <StoreGallery />
        </div>
      </main>
    </div>
  )
}
