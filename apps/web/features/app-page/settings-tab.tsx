'use client'

import { type PortfolioConnection, VENUES } from '@soba/core'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { LoginPill } from '@/components/kit/app-mark'
import { buttonClasses } from '@/components/ui/button'
import { loginStatus } from '@/lib/graph'
import { ROUTES } from '@/lib/routes'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <span className="text-sm text-muted-ink">{label}</span>
      <span className="text-sm text-ink">{children}</span>
    </div>
  )
}

/**
 * This app's own settings: what it's connected as, in which world, what it
 * can do now and the one fix. Changing the key, pausing and disconnecting move
 * here from the Apps page with the new connect flow (R6-4).
 */
export function SettingsTab({ connection }: { connection: PortfolioConnection }) {
  const c = connection
  const blocked = loginStatus(c)
  return (
    <div className="flex flex-col gap-6">
      <div className="divide-y divide-hairline rounded-lg bg-surface px-5 shadow-sm">
        <Row label="App">{VENUES[c.venue].name}</Row>
        <Row label="World">{MODE_NAME[c.mode]}</Row>
        <Row label="Connected as">
          <span className="num">{c.accountRef}</span>
        </Row>
        <Row label="Can Sōba trade here?">
          <LoginPill condition={blocked} />
        </Row>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href={ROUTES.apps} className={buttonClasses('secondary', 'sm')}>
          Change key, pause or disconnect
        </Link>
        <span className="text-sm text-muted-ink">Opens the Apps page until this moves here.</span>
      </div>
    </div>
  )
}
