'use client'

import { RefreshCw } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useState } from 'react'
import { Toaster } from 'sonner'
import { LiveProvider } from '@/components/app/live'
import { PrivacyProvider } from '@/components/kit/privacy'
import { NansenCredit } from '@/components/nansen-credit'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { SidebarProvider } from '@/components/ui/sidebar'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ConnectProvider } from '@/features/connect/connect-dialog'
import { AddMoneyProvider } from '@/features/money/add-money'
import { TryStrip } from '@/features/try/try-strip'
import { authClient, isGuest } from '@/lib/auth-client'
import type { Source } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { useMediaQuery } from '@/lib/use-media-query'
import { AskPanel } from './ask-panel'
import { CommandMenu } from './command-menu'
import { MobileNav } from './mobile-nav'
import { ShellStateProvider, useShell } from './shell-state'
import { AppSidebar } from './sidebar'
import { Topbar } from './topbar'

/** How often a page that lost Sōba asks again. */
const SESSION_RETRY_MS = 5_000

/** Wide enough to start open; narrower, it starts as an icon rail. */
const SIDEBAR_WIDE_QUERY = '(min-width: 1280px)'
const SIDEBAR_CLOSED_KEY = 'soba.sidebarCollapsed'

/**
 * shadcn's SidebarProvider, controlled. Until you choose, it starts open on
 * wide screens and as a rail below 1280px. Once you open or collapse it (the
 * button or ⌘B, at any width), your choice wins and is remembered on this
 * device.
 */
function SidebarFrame({ children }: { children: ReactNode }) {
  const wide = useMediaQuery(SIDEBAR_WIDE_QUERY)
  const [choice, setChoice] = useState<boolean | null>(null)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_CLOSED_KEY)
      if (saved !== null) setChoice(saved !== '1')
    } catch {}
  }, [])
  return (
    <SidebarProvider
      open={choice ?? wide}
      onOpenChange={(open) => {
        setChoice(open)
        try {
          localStorage.setItem(SIDEBAR_CLOSED_KEY, open ? '0' : '1')
        } catch {}
      }}
      className="bg-canvas"
    >
      {children}
    </SidebarProvider>
  )
}

function ThemedToaster() {
  const { askOpen } = useShell()
  const phone = useMediaQuery('(max-width: 767px)')
  return (
    <Toaster
      theme="dark"
      // Out of Ask Sōba's way while it is open (its composer sits bottom-right); on phones
      // from the top, clear of the tab bar and the trade page's Long / Short bar.
      position={askOpen || phone ? 'top-center' : 'bottom-right'}
      offset={24}
      mobileOffset={{ top: 12 }}
      // Every toast can be closed (alerts draw their own close; see kit/notice-toast).
      closeButton
      toastOptions={{
        classNames: {
          toast: '!rounded-xl !bg-raised !text-ink !shadow-lg !border-0 !ring-1 !ring-hairline !font-sans',
          description: '!text-muted-ink',
          actionButton: '!bg-accent !text-on-accent !rounded-sm',
          closeButton: '!bg-raised !text-muted-ink !border-hairline hover:!text-ink',
        },
      }}
    />
  )
}

/** A page's skeleton while the session is checked: the real layout, quiet. */
export function ShellSkeleton() {
  return (
    <Loading label="Loading your dashboard" className="flex flex-col gap-5">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-5">
          <Skeleton className="h-24 rounded-lg" />
          <Skeleton className="h-80 rounded-lg" />
        </div>
        <Skeleton className="h-96 rounded-lg max-xl:hidden" />
      </div>
    </Loading>
  )
}

/**
 * The frame every app page sits in (Zentra): sidebar, top bar, the page, a
 * slim footer; on phones a tab bar instead of the sidebar. Ask Sōba and the
 * command menu live here so they open from anywhere.
 */
function ShellFrame({
  source,
  banner,
  children,
}: {
  source: Source
  banner?: ReactNode
  children: ReactNode
}) {
  return (
    <ShellStateProvider source={source}>
      <PrivacyProvider>
        <TooltipProvider>
          <SidebarFrame>
            <AppSidebar />
            <div className="flex min-w-0 flex-1 flex-col">
              <Topbar />
              {banner}
              <main
                id="main"
                tabIndex={-1}
                className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 pb-28 outline-none sm:px-6 sm:pt-6 md:pb-10"
              >
                {children}
              </main>
              <footer className="mx-auto w-full max-w-[1440px] px-6 pb-24 md:pb-6">
                <NansenCredit className="text-center text-2xs text-faint" />
              </footer>
            </div>
            <MobileNav />
            <AskPanel />
            <CommandMenu />
            <ThemedToaster />
          </SidebarFrame>
        </TooltipProvider>
      </PrivacyProvider>
    </ShellStateProvider>
  )
}

/**
 * The signed-in app. Signed-out visitors are sent to sign in and brought back
 * here afterwards; an unreachable server never signs anyone out.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session, isPending, error, refetch } = authClient.useSession()
  const unreachable = !session && Boolean(error)

  useEffect(() => {
    if (!isPending && !session && !error)
      router.replace(`${ROUTES.signIn}?next=${encodeURIComponent(pathname)}`)
  }, [isPending, session, error, pathname, router])

  useEffect(() => {
    if (!unreachable) return
    const timer = setInterval(() => void refetch(), SESSION_RETRY_MS)
    return () => clearInterval(timer)
  }, [unreachable, refetch])

  if (session) {
    return (
      <LiveProvider source="me">
        <ConnectProvider>
          <AddMoneyProvider>
            {/* A visitor trying Sōba sees whose accounts these are, and the way to make it theirs. */}
            <ShellFrame source="me" banner={isGuest(session.user) ? <TryStrip /> : undefined}>
              {children}
            </ShellFrame>
          </AddMoneyProvider>
        </ConnectProvider>
      </LiveProvider>
    )
  }
  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pt-6 sm:px-6">
      {unreachable ? (
        <Card className="mx-auto mt-16 max-w-md">
          <EmptyState
            icon={RefreshCw}
            title="Sōba can’t be reached right now"
            body="Your accounts are untouched. This page comes back by itself."
            action={
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : (
        <ShellSkeleton />
      )}
    </div>
  )
}
