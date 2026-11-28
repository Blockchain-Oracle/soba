'use client'

import { motion } from 'motion/react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { GithubMark } from '@/components/brand/github-mark'
import { LogoMark } from '@/components/brand/logo'
import { NansenCredit } from '@/components/nansen-credit'
import { buttonClasses } from '@/components/ui/button'
import { API_ORIGIN, DOCS_URL, GITHUB_URL, TELEGRAM_BOT_URL } from '@/lib/config'
import { LANDING_SECTIONS, ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

const COLUMNS = [
  {
    title: 'Sōba',
    links: [
      { label: 'Try free', href: ROUTES.try },
      ...LANDING_SECTIONS,
      { label: 'Demo', href: ROUTES.demo },
      { label: 'Get it on G2', href: ROUTES.get },
      { label: 'Docs', href: DOCS_URL },
    ],
  },
  {
    title: 'Your account',
    links: [
      { label: 'Sign in', href: ROUTES.signIn },
      { label: 'Link glasses', href: ROUTES.link },
      { label: 'Your apps', href: ROUTES.app },
      { label: 'Activity', href: ROUTES.activity },
      { label: 'Privacy', href: ROUTES.privacy },
      { label: 'Terms', href: ROUTES.terms },
    ],
  },
  {
    title: 'Elsewhere',
    links: [
      { label: 'GitHub', href: GITHUB_URL },
      { label: 'Telegram bot', href: TELEGRAM_BOT_URL },
      { label: 'Even Realities G2', href: 'https://www.evenrealities.com' },
    ],
  },
]

/**
 * The end of the page (21st.dev "Giant Wordmark Footer", reworked): the one
 * invitation, the directory with Sōba's status, then the name itself, huge,
 * rising out of the bottom edge with the lens's light on it.
 */
export function SiteFooter() {
  const online = useOnline()

  return (
    <footer className="stage relative overflow-hidden border-t border-hairline">
      <div className="mx-auto max-w-[1180px] px-5 pt-20 md:px-10 md:pt-24">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-heading-lg text-on-stage">Trade with your eyes up.</p>
            <p className="mt-2 max-w-[440px] text-on-stage-dim">
              Try it first on practice accounts Sōba lends you, or connect your own.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href={ROUTES.try} className={buttonClasses('primary', 'md', 'rounded-full px-5')}>
              Try free
            </Link>
            <Link
              href={ROUTES.signIn}
              className="inline-flex h-12 items-center rounded-full border border-rule bg-control px-5 font-medium text-on-stage transition-colors hover:bg-control-hover"
            >
              Get started
            </Link>
          </div>
        </div>

        {/* Phones: the links two to a row, so the page ends in one screen, not a long list. */}
        <div className="mt-16 grid grid-cols-2 gap-x-6 gap-y-10 border-t border-hairline pt-10 sm:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))]">
          <div className="col-span-2 flex flex-col gap-3 sm:col-span-1">
            <p className="flex items-center gap-2.5 text-lg font-semibold tracking-[-0.03em] text-on-stage">
              <LogoMark /> Sōba
            </p>
            <p className="max-w-[260px] text-sm text-on-stage-dim">
              Your trading day on Even G2 glasses. Sōba places only the trades you confirm and never
              withdraws.
            </p>
            <p className="mt-1 flex items-center gap-2 text-sm text-on-stage-dim" aria-live="polite">
              <span
                aria-hidden
                className={cn(
                  'size-1.5 rounded-full',
                  online === null ? 'bg-on-stage-dim' : online ? 'bg-status' : 'bg-down',
                )}
              />
              {online === null
                ? 'Checking Sōba…'
                : online
                  ? 'Sōba is online'
                  : 'Sōba can’t be reached right now'}
            </p>
          </div>
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title} className="flex flex-col gap-3">
              <p className="text-sm font-medium text-on-stage">{column.title}</p>
              <ul className="flex flex-col gap-2">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-on-stage-dim transition-colors hover:text-on-stage"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-3 text-xs text-on-stage-dim">
          <p>Built for the Heads Up hackathon. Not financial advice. Sōba never holds your money.</p>
          <div className="flex items-center gap-4">
            <NansenCredit className="" />
            <a
              href={GITHUB_URL}
              aria-label="Sōba on GitHub"
              className="inline-flex size-8 items-center justify-center rounded-full border border-rule text-on-stage-dim transition-colors hover:text-on-stage"
            >
              <GithubMark className="size-4" />
            </a>
          </div>
        </div>
      </div>

      {/* The name, huge, half below the edge, lit like the lens. */}
      <div aria-hidden className="relative mt-6 h-[clamp(90px,17vw,260px)] select-none">
        <div className="absolute inset-0 bg-[radial-gradient(rgba(200,240,220,0.08)_1px,transparent_1.2px)] [background-size:14px_14px] [mask-image:linear-gradient(180deg,transparent,#000_60%)]" />
        <motion.p
          initial={{ y: '40%', opacity: 0 }}
          whileInView={{ y: '0%', opacity: 1 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-x-0 top-0 text-center text-[clamp(140px,30vw,460px)] leading-[0.78] font-semibold tracking-[-0.07em] text-transparent [background-clip:text] [background-image:linear-gradient(180deg,var(--soba-watermark-top),var(--soba-watermark-bottom)_70%)] [-webkit-background-clip:text]"
        >
          Sōba
        </motion.p>
      </div>
    </footer>
  )
}

/** Whether Sōba's server answers: checked now and every half minute. */
function useOnline(): boolean | null {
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
  return online
}
