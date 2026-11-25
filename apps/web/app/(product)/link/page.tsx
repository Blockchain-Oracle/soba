import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Logo } from '@/components/brand/logo'
import { LinkFlow } from '@/components/link/link-flow'
import { SiteFooter } from '@/components/site-footer'
import { ThemeToggle } from '@/components/ui/theme-toggle'

export const metadata: Metadata = { title: 'Link your glasses' }

export default function LinkPage() {
  return (
    <>
      <header className="border-b border-edge bg-panel">
        <div className="mx-auto flex h-16 max-w-[1284px] items-center justify-between px-4">
          <Logo />
          <ThemeToggle />
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1284px] px-4 pt-3 pb-24 outline-none md:pt-16"
      >
        <Suspense fallback={<div className="h-64 animate-pulse rounded-[20px] bg-control" />}>
          <LinkFlow />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  )
}
