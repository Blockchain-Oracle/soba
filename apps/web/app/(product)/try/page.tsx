import type { Metadata } from 'next'
import { StartTry } from '@/features/try/start-try'

export const metadata: Metadata = {
  title: 'Try Sōba',
  description: 'Use Sōba on practice accounts it lends you: every feature, nothing to set up, no real money.',
}

export default function TryPage() {
  return <StartTry />
}
