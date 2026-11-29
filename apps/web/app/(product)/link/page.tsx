import { ArrowLeft } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { Logo } from '@/components/brand/logo'
import { LinkFlow } from '@/components/link/link-flow'
import { ThemeToggle } from '@/components/theme-toggle'
import { Skeleton } from '@/components/ui/skeleton'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = { title: 'Link your glasses' }

export default function LinkPage() {
  return (
    // Black glass under the glasses, so the stage and the page are one dark.
    <div className="min-h-svh bg-lens-ground">
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex h-16 max-w-[1284px] items-center justify-between px-4">
          <Logo />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href={ROUTES.home}
              className="flex items-center gap-1.5 text-sm text-muted-ink hover:text-ink"
            >
              <ArrowLeft className="size-4" aria-hidden />
              Back to Sōba
            </Link>
          </div>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1284px] px-4 pt-3 pb-24 outline-none md:pt-10"
      >
        <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
          <LinkFlow />
        </Suspense>
      </main>
    </div>
  )
}
