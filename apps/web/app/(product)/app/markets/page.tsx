import type { Metadata } from 'next'
import { Suspense } from 'react'
import { MarketsPage } from '@/components/markets/markets-page'

export const metadata: Metadata = { title: 'Markets' }

export default function Page() {
  // The tab lives in the address (?tab=bets): read on the client.
  return (
    <Suspense>
      <MarketsPage />
    </Suspense>
  )
}
