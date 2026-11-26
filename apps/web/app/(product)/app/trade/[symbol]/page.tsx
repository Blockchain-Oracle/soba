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

export default async function Page({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params
  return <TradePage symbol={decodeURIComponent(symbol)} />
}
