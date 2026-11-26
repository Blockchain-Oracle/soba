import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Logo } from '@/components/brand/logo'
import { LinkFlow } from '@/components/link/link-flow'
import { SiteFooter } from '@/components/site-footer'
import { Skeleton } from '@/components/ui/skeleton'

export const metadata: Metadata = { title: 'Link your glasses' }

export default function LinkPage() {
  return (
    <>
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex h-16 max-w-[1284px] items-center justify-between px-4">
          <Logo />
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1284px] px-4 pt-3 pb-24 outline-none md:pt-16"
      >
        <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
          <LinkFlow />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  )
}
