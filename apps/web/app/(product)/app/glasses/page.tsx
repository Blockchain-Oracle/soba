import type { Metadata } from 'next'
import { GlassesPage } from '@/components/glasses/glasses-page'

export const metadata: Metadata = { title: 'Glasses' }

export default function Page() {
  return <GlassesPage />
}
