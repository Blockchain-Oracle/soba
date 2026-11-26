import { VENUE_IDS, VENUES, type VenueId } from '@soba/core'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { AppPage } from '@/features/app-page/app-page'

const isVenue = (v: string): v is VenueId => (VENUE_IDS as readonly string[]).includes(v)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ venue: string }>
}): Promise<Metadata> {
  const { venue } = await params
  return { title: isVenue(venue) ? VENUES[venue].name : 'Not found' }
}

/** One app's own page: /app/hyperliquid, /app/bybit, … Anything else is a 404. */
export default async function VenuePage({ params }: { params: Promise<{ venue: string }> }) {
  const { venue } = await params
  if (!isVenue(venue)) notFound()
  return <AppPage venue={venue} />
}
