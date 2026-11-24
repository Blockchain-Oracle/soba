import type { Metadata } from 'next'
import { GlassesPage } from '@/components/mirror/glasses-page'

export const metadata: Metadata = { title: 'Your glasses' }

export default function Page() {
  return <GlassesPage />
}
