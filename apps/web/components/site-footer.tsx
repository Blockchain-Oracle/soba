'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Logo } from '@/components/brand/logo'
import { NansenCredit } from '@/components/nansen-credit'
import { API_ORIGIN } from '@/lib/config'
import { LANDING_SECTIONS, ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

const COLUMNS = [
  {
    title: 'Sōba',
    links: [{ label: 'Live demo', href: ROUTES.demo }, ...LANDING_SECTIONS],
  },
  {
    title: 'Your account',
    links: [
      { label: 'Sign in', href: ROUTES.signIn },
      { label: 'Link glasses', href: ROUTES.link },
      { label: 'Your apps', href: ROUTES.apps },
      { label: 'Activity', href: ROUTES.activity },
    ],
  },
  {
    title: 'Elsewhere',
    links: [{ label: 'Even Realities G2', href: 'https://www.evenrealities.com' }],
  },
]

/** Directory footer (Kraken recipe): white link columns, then a quieter band with status and legal. */
export function SiteFooter() {
  const [online, setOnline] = useState<boolean | null>(null)

  useEffect(() => {
    let alive = true
    const check = () =>
      fetch(`${API_ORIGIN}/health`, { cache: 'no-store' })
        .then((r) => alive && setOnline(r.ok))
        .catch(() => alive && setOnline(false))
    void check()
    const timer = setInterval(check, 30_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  return (
    <footer className="bg-panel">
      <div className="mx-auto grid max-w-[1284px] gap-10 px-4 pt-10 pb-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="flex max-w-[320px] flex-col gap-3">
          <Logo />
          <p className="text-sm text-caption">
            Your trading session on Even G2 glasses. Sōba places only the trades you confirm and never
            withdraws.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title} className="flex flex-col gap-3">
              <p className="text-sm font-medium text-headline">{column.title}</p>
              <ul className="flex flex-col gap-2">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-caption hover:text-headline hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="bg-canvas">
        <div className="mx-auto flex max-w-[1284px] flex-wrap items-center justify-between gap-3 px-4 py-8 text-[13px] text-dim">
          <p className="flex items-center gap-2">
            <span
              aria-hidden
              className={cn(
                'size-1.5 rounded-full',
                online === null ? 'bg-dim' : online ? 'bg-status' : 'bg-down',
              )}
            />
            {online === null
              ? 'Checking Sōba…'
              : online
                ? 'Sōba is online'
                : 'Sōba can’t be reached right now'}
          </p>
          <p>Built for the Heads Up hackathon. Not financial advice. Sōba never holds your money.</p>
          <NansenCredit className="" />
        </div>
      </div>
    </footer>
  )
}
