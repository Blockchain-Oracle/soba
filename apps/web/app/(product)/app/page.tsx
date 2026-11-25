import type { Metadata } from 'next'
import { Dashboard } from '@/components/dashboard/dashboard'

export const metadata: Metadata = { title: 'Your portfolio' }

export default function HomePage() {
  return <Dashboard source="me" />
}
