'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Logo } from '@/components/brand/logo'
import { API_ORIGIN } from '@/lib/config'
import { cn } from '@/lib/utils'

const COLUMNS = [
  {
    title: 'Sōba',
    links: [
      { label: 'Link glasses', href: '/link' },
      { label: 'Your glasses', href: '/app' },
      { label: 'Connections', href: '/app/connections' },
      { label: 'Activity', href: '/app/activity' },
    ],
  },
  {
    title: 'Learn',
    links: [
      { label: 'How it works', href: '/#how' },
      { label: 'Safety', href: '/#safety' },
      { label: 'Supported apps', href: '/#apps' },
    ],
  },
  {
    title: 'Elsewhere',
    links: [
      { label: 'Telegram bot', href: 'https://t.me/soba1_bot' },
      { label: 'Even Realities G2', href: 'https://www.evenrealities.com' },
    ],
  },
]

/** Dense black footer with a live status lamp (it really pings the API). */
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
    <footer className="border-t border-edge bg-canvas">
      <div className="mx-auto grid max-w-[1856px] gap-14 px-5 py-16 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:px-8 md:py-20">
        <div className="flex max-w-[320px] flex-col gap-4">
          <Logo />
          <p className="text-[15px] text-caption">
            Your trading session on Even G2 glasses. It reads positions and places only the orders you
            confirm. It never withdraws.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
          {COLUMNS.map((column) => (
            <div key={column.title} className="flex flex-col gap-4">
              <p className="eyebrow text-headline">{column.title}</p>
              <ul className="flex flex-col gap-3">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="rounded-[4px] text-[15px] text-caption transition-colors hover:text-headline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-edge">
        <div className="mx-auto flex max-w-[1856px] flex-wrap items-center justify-between gap-4 px-5 py-5 md:px-8">
          <p className="eyebrow flex items-center gap-2">
            <span
              className={cn(
                'size-1.5 rounded-full',
                online === null ? 'bg-dim' : online ? 'bg-status' : 'bg-down',
              )}
            />
            {online === null ? 'Checking Sōba…' : online ? 'Sōba is online' : 'Sōba is unreachable'}
          </p>
          <p className="eyebrow">Built for the Heads Up hackathon · Not financial advice</p>
        </div>
      </div>
    </footer>
  )
}
