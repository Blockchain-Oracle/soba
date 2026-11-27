import type { Metadata } from 'next'
import { AutomatePage } from '@/components/shortcuts/shortcuts-page'

export const metadata: Metadata = { title: 'Automate' }

export default function Page() {
  return <AutomatePage />
}
