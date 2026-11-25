import type { ReactNode } from 'react'
import { QueryProvider } from '@/components/providers/query-provider'

/** Product pages (the app, the demo, sign-in, linking) share one data cache. */
export default function ProductLayout({ children }: { children: ReactNode }) {
  return <QueryProvider>{children}</QueryProvider>
}
