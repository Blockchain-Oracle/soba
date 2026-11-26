import type { Metadata } from 'next'
import { ShortcutsPage } from '@/components/shortcuts/shortcuts-page'

export const metadata: Metadata = { title: 'Shortcuts' }

export default function Page() {
  return <ShortcutsPage />
}
