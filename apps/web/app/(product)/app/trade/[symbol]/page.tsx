import type { Metadata } from 'next'
import { TradePage } from '@/components/trade/trade-page'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ symbol: string }>
}): Promise<Metadata> {
  const { symbol } = await params
  return { title: `Trade ${decodeURIComponent(symbol)}` }
}

/** `?connection=` opens the ticket on that app (an app page's "New trade"). */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ symbol: string }>
  searchParams: Promise<{ connection?: string }>
}) {
  const { symbol } = await params
  const { connection } = await searchParams
  return <TradePage symbol={decodeURIComponent(symbol)} connectionId={connection ?? null} />
}
