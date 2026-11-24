import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Logo } from '@/components/brand/logo'
import { LinkFlow } from '@/components/link/link-flow'
import { SiteFooter } from '@/components/site-footer'

export const metadata: Metadata = { title: 'Link your glasses' }

export default function LinkPage() {
  return (
    <>
      <header className="border-b border-edge">
        <div className="mx-auto flex h-16 max-w-[1376px] items-center px-5 md:px-8">
          <Logo />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1376px] px-5 pt-3 pb-24 md:px-8 md:pt-20">
        <Suspense fallback={<div className="h-64 animate-pulse bg-band" />}>
          <LinkFlow />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  )
}
