'use client'

import { Eye } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { LiveProvider } from '@/components/app/live'
import { ShellFrame } from '@/components/shell/app-shell'
import { ROUTES } from '@/lib/routes'

/**
 * The public demo (§R9): the same app as your own, fed by real public accounts,
 * read-only, with one line saying so and a way to start your own.
 */
export function DemoShell({ children }: { children: ReactNode }) {
  return (
    <LiveProvider source="demo">
      <ShellFrame
        source="demo"
        banner={
          <aside aria-label="About this demo" className="border-b border-hairline bg-accent-soft">
            <p className="mx-auto flex max-w-[1440px] items-center gap-2 px-4 py-2 text-sm text-ink sm:px-6">
              <Eye className="size-4 shrink-0 text-accent-ink" aria-hidden />
              <span className="min-w-0 flex-1">
                Live demo: real public Hyperliquid and Polymarket accounts, read-only.
              </span>
              <Link href={ROUTES.signIn} className="shrink-0 font-medium text-accent-ink hover:underline">
                Use your own
              </Link>
            </p>
          </aside>
        }
      >
        {children}
      </ShellFrame>
    </LiveProvider>
  )
}
