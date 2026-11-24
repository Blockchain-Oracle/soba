import { headers } from 'next/headers'
import type { ReactNode } from 'react'
import { AppShell } from '@/components/app/app-shell'
import { AppProviders } from '@/components/app/providers'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const cookies = (await headers()).get('cookie')
  return (
    <AppProviders cookies={cookies}>
      <AppShell>{children}</AppShell>
    </AppProviders>
  )
}
