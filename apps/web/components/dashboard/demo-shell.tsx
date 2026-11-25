'use client'

import { Eye } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { LiveProvider } from '@/components/app/live'
import { Logo } from '@/components/brand/logo'
import { buttonClasses } from '@/components/ui/command-button'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { ROUTES } from '@/lib/routes'

/**
 * The public demo's frame (§R9): the same dashboard as your own, fed by real
 * public accounts, with a clear "read-only" line and a way to start your own.
 */
export function DemoShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-0 z-40 border-b border-edge bg-panel/85 backdrop-blur-xl supports-[backdrop-filter]:bg-panel/70">
        <div className="mx-auto flex h-16 max-w-[1284px] items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="rounded-[8px] bg-soft px-2 py-0.5 text-[12px] font-medium text-command">
              Live demo
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Link href={ROUTES.signIn} className={buttonClasses('primary', 'sm')}>
              Connect your apps
            </Link>
          </div>
        </div>
      </header>
      <aside aria-label="About this demo" className="border-b border-edge bg-panel">
        <p className="mx-auto flex max-w-[1284px] items-center gap-2 px-4 py-2.5 text-[13px] text-caption">
          <Eye className="size-4 shrink-0" aria-hidden />
          Real public accounts on Hyperliquid and Polymarket, live and read-only. Sōba can’t trade here.
        </p>
      </aside>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1284px] flex-1 px-4 pt-6 pb-16 outline-none sm:pt-8"
      >
        <LiveProvider source="demo">{children}</LiveProvider>
      </main>
    </div>
  )
}
