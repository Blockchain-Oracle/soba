import type { Metadata } from 'next'
import { Suspense } from 'react'
import { BetPage } from '@/components/bets/bet-page'

export const metadata: Metadata = { title: 'Bet' }

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  // The picked outcome lives in the address (?outcome=…): read on the client.
  return (
    <Suspense>
      <BetPage slug={decodeURIComponent(slug)} />
    </Suspense>
  )
}
