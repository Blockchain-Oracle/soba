import type { Metadata } from 'next'
import { Home } from '@/features/home/home'

export const metadata: Metadata = { title: 'Home' }

export default function HomePage() {
  return <Home />
}
