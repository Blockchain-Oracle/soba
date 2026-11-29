'use client'

import { ArrowUpRight, ChevronDown, Menu, Play, X } from 'lucide-react'
import { motion, useMotionValueEvent, useScroll } from 'motion/react'
import Image from 'next/image'
import Link from 'next/link'
import { NavigationMenu } from 'radix-ui'
import { type ReactNode, useState } from 'react'
import { EvenMark } from '@/components/brand/even-mark'
import { GithubMark } from '@/components/brand/github-mark'
import { LogoMark } from '@/components/brand/logo'
import { ThemeToggle } from '@/components/theme-toggle'
import { buttonClasses } from '@/components/ui/button'
import { Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer'
import { authClient, isGuest } from '@/lib/auth-client'
import { DOCS_URL, GITHUB_URL, TELEGRAM_BOT_URL } from '@/lib/config'
import { LANDING_SECTIONS, ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { TickerStrip } from './ticker-strip'

/** Past this far down, scrolling on hides the bar (the film gets the whole screen); scrolling up brings it back. */
const HIDE_AFTER_PX = 160

/** Everything that isn't a landing section, each with what it is in a line. */
const RESOURCES: { href: string; label: string; hint: string; icon: ReactNode; external?: boolean }[] = [
  {
    href: DOCS_URL,
    label: 'Docs',
    hint: 'How every part works',
    icon: <span className="font-mono text-[11px] text-muted-ink">{'{}'}</span>,
    external: true,
  },
  {
    href: TELEGRAM_BOT_URL,
    label: 'Telegram bot',
    hint: '@soba1_bot, alerts and Ask',
    icon: <Image src="/logos/telegram.svg" alt="" width={16} height={16} unoptimized />,
    external: true,
  },
  {
    href: GITHUB_URL,
    label: 'GitHub',
    hint: 'The code, MIT licensed',
    icon: <GithubMark className="size-4 text-ink" />,
    external: true,
  },
]

const trigger =
  'group inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-sm font-medium text-on-stage-dim transition-colors hover:text-on-stage data-[state=open]:bg-control data-[state=open]:text-on-stage'

const panel =
  'absolute top-full left-0 mt-2 rounded-2xl border border-hairline bg-surface/95 p-2 shadow-[var(--soba-shadow-lg)] backdrop-blur-xl data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95'

/**
 * The site bar: the live price banner, then one dark glass capsule floating over
 * the picture. Two menus (Product: the landing's chapters; Resources: docs,
 * bot, code), each item with a line saying what it is; the demo sits on its own
 * beside Get on G2,
 * then "Get on G2" with Even's mark, Sign in and Try free. While you
 * scroll down into the film it steps out of the way; any scroll up brings it back.
 */
export function SiteHeader() {
  // A signed-in member goes straight in; a visitor (or a demo account) sees Sign in and Try free.
  const session = authClient.useSession()
  const user = session.data?.user
  const member = Boolean(user) && !isGuest(user)
  // Until the session is known, show neither: a signed-in member never sees a flash of Sign in.
  const known = !session.isPending
  const { scrollY } = useScroll()
  const [hidden, setHidden] = useState(false)
  const [open, setOpen] = useState(false)

  useMotionValueEvent(scrollY, 'change', (y) => {
    const before = scrollY.getPrevious() ?? 0
    const next = y > before && y > HIDE_AFTER_PX
    if (next !== hidden) setHidden(next)
  })

  return (
    <motion.header
      initial={false}
      animate={{ y: hidden && !open ? '-120%' : '0%' }}
      transition={{ duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
      className="fixed inset-x-0 top-0 z-50"
    >
      <TickerStrip />
      <div className="px-3 pt-3">
        <nav
          aria-label="Sōba"
          className="mx-auto flex h-14 max-w-[1080px] items-center justify-between gap-3 site-capsule rounded-full pr-2 pl-5 backdrop-blur-xl"
        >
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-lg font-semibold tracking-[-0.03em] text-on-stage"
            >
              <LogoMark />
              Sōba
            </Link>

            <NavigationMenu.Root delayDuration={80} className="relative max-md:hidden">
              <NavigationMenu.List className="flex items-center gap-1">
                <NavigationMenu.Item className="relative">
                  <NavigationMenu.Trigger className={trigger}>
                    Product
                    <ChevronDown
                      className="size-3.5 transition-transform duration-200 group-data-[state=open]:rotate-180"
                      aria-hidden
                    />
                  </NavigationMenu.Trigger>
                  <NavigationMenu.Content className={cn(panel, 'grid w-[440px] grid-cols-2 gap-1')}>
                    {LANDING_SECTIONS.map((s) => (
                      <MenuLink key={s.href} href={s.href} label={s.label} hint={s.hint} />
                    ))}
                  </NavigationMenu.Content>
                </NavigationMenu.Item>
                <NavigationMenu.Item className="relative">
                  <NavigationMenu.Trigger className={trigger}>
                    Resources
                    <ChevronDown
                      className="size-3.5 transition-transform duration-200 group-data-[state=open]:rotate-180"
                      aria-hidden
                    />
                  </NavigationMenu.Trigger>
                  <NavigationMenu.Content className={cn(panel, 'flex w-[300px] flex-col gap-1')}>
                    {RESOURCES.map((r) => (
                      <MenuLink key={r.href} {...r} />
                    ))}
                  </NavigationMenu.Content>
                </NavigationMenu.Item>
              </NavigationMenu.List>
            </NavigationMenu.Root>
          </div>

          <div className="flex items-center gap-1.5">
            {/* The demo: the film and every trade it made, one click from anywhere. A quiet pill with
                the lens's green play mark, so it reads "watch" and never competes with Try free. */}
            <Link
              href={ROUTES.demo}
              className="group inline-flex h-10 items-center gap-2 rounded-full bg-control px-3.5 text-sm font-medium whitespace-nowrap text-on-stage transition-colors hover:bg-control-hover max-md:hidden"
            >
              <span
                aria-hidden
                className="flex size-5 items-center justify-center rounded-full bg-lens/15 text-lens ring-1 ring-lens/30 transition-transform group-hover:scale-110"
              >
                <Play className="size-2.5 translate-x-px fill-current" strokeWidth={0} />
              </span>
              Demo
            </Link>
            <Link
              href={ROUTES.get}
              className="group relative isolate inline-flex h-10 items-center gap-2 overflow-hidden rounded-full border border-rule bg-surface px-3.5 text-sm font-medium whitespace-nowrap text-ink shadow-[var(--soba-shadow-xs)] transition-colors hover:border-outline dark:border-white/12 dark:bg-black dark:text-white dark:hover:border-white/25 max-md:hidden"
            >
              <span aria-hidden className="even-badge-sheen" />
              <EvenMark lit className="h-3 w-3.5" />
              Get on G2
            </Link>
            <a
              href={GITHUB_URL}
              aria-label="Sōba on GitHub"
              title="Sōba on GitHub"
              className="inline-flex size-10 items-center justify-center rounded-full text-on-stage-dim transition-colors hover:bg-control hover:text-on-stage max-lg:hidden"
            >
              <GithubMark className="size-[18px]" />
            </a>
            <ThemeToggle className="max-lg:hidden" />
            {!known ? (
              <span aria-hidden className="h-10 w-[92px] max-[339px]:hidden" />
            ) : member ? (
              <Link href={ROUTES.app} className={buttonClasses('primary', 'sm', 'rounded-full px-4')}>
                Open app
              </Link>
            ) : (
              <>
                <Link
                  href={ROUTES.signIn}
                  className="inline-flex h-10 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap text-on-stage-dim transition-colors hover:text-on-stage max-md:hidden"
                >
                  Sign in
                </Link>
                <Link
                  href={ROUTES.try}
                  className={buttonClasses('primary', 'sm', 'rounded-full px-4 max-[339px]:hidden')}
                >
                  Try free
                </Link>
              </>
            )}
            <Drawer open={open} onOpenChange={setOpen}>
              <DrawerTrigger
                aria-label="Open menu"
                className="touch-target inline-flex size-10 items-center justify-center rounded-full text-on-stage transition-colors hover:bg-control md:hidden"
              >
                <Menu className="size-5" strokeWidth={1.75} aria-hidden />
              </DrawerTrigger>
              <DrawerContent className="rounded-t-[20px] border-none bg-surface px-4 pb-[max(20px,env(safe-area-inset-bottom))]">
                <div className="flex items-center justify-between pt-2 pb-1">
                  <DrawerTitle className="text-sm font-medium text-muted-ink">Menu</DrawerTitle>
                  <ThemeToggle className="ml-auto" />
                  <DrawerClose
                    aria-label="Close menu"
                    className="inline-flex size-11 items-center justify-center rounded-[12px] text-muted-ink hover:bg-control"
                  >
                    <X className="size-5" strokeWidth={1.75} aria-hidden />
                  </DrawerClose>
                </div>
                <Link
                  href={ROUTES.get}
                  onClick={() => setOpen(false)}
                  className="relative isolate mt-1 flex h-14 items-center gap-3 overflow-hidden rounded-2xl bg-black px-4 text-white"
                >
                  <span aria-hidden className="even-badge-sheen" />
                  <EvenMark lit className="h-4 w-5" />
                  <span className="font-medium">Get Sōba on your G2</span>
                  <ArrowUpRight className="ml-auto size-4 text-white/60" aria-hidden />
                </Link>
                <Link
                  href={ROUTES.demo}
                  onClick={() => setOpen(false)}
                  className="mt-2 flex h-14 items-center gap-3 rounded-2xl bg-control px-4 text-ink"
                >
                  <span
                    aria-hidden
                    className="flex size-7 items-center justify-center rounded-full bg-lens/15 text-lens ring-1 ring-lens/30"
                  >
                    <Play className="size-3 translate-x-px fill-current" strokeWidth={0} />
                  </span>
                  <span className="font-medium">Watch the demo</span>
                  <ArrowUpRight className="ml-auto size-4 text-muted-ink" aria-hidden />
                </Link>
                <DrawerGroup title="Product">
                  {LANDING_SECTIONS.map((s) => (
                    <Link key={s.href} href={s.href} onClick={() => setOpen(false)} className="drawer-link">
                      {s.label}
                    </Link>
                  ))}
                </DrawerGroup>
                <DrawerGroup title="Resources">
                  {RESOURCES.map((r) => (
                    <a key={r.href} href={r.href} onClick={() => setOpen(false)} className="drawer-link">
                      {r.label}
                    </a>
                  ))}
                </DrawerGroup>
                {member ? (
                  <Link
                    href={ROUTES.app}
                    onClick={() => setOpen(false)}
                    className={buttonClasses('primary', 'md', 'mt-4 w-full')}
                  >
                    Open app
                  </Link>
                ) : (
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Link
                      href={ROUTES.signIn}
                      onClick={() => setOpen(false)}
                      className={buttonClasses('secondary')}
                    >
                      Sign in
                    </Link>
                    <Link
                      href={ROUTES.try}
                      onClick={() => setOpen(false)}
                      className={buttonClasses('primary')}
                    >
                      Try free
                    </Link>
                  </div>
                )}
              </DrawerContent>
            </Drawer>
          </div>
        </nav>
      </div>
    </motion.header>
  )
}

/** One item in a menu: what it is and, under it, what you get there. */
function MenuLink({
  href,
  label,
  hint,
  icon,
  external,
}: {
  href: string
  label: string
  hint: string
  icon?: ReactNode
  external?: boolean
}) {
  const body = (
    <>
      {icon && (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-hairline bg-control">
          {icon}
        </span>
      )}
      <span className="min-w-0">
        <span className="flex items-center gap-1 text-sm font-medium text-on-stage">
          {label}
          {external && <ArrowUpRight className="size-3 text-faint" aria-hidden />}
        </span>
        <span className="mt-0.5 block text-xs text-on-stage-dim">{hint}</span>
      </span>
    </>
  )
  const classes = 'flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-control'
  return (
    <NavigationMenu.Link asChild>
      {external ? (
        <a href={href} className={classes}>
          {body}
        </a>
      ) : (
        <Link href={href} className={classes}>
          {body}
        </Link>
      )}
    </NavigationMenu.Link>
  )
}

function DrawerGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <p className="px-1 text-xs font-medium tracking-wide text-muted-ink uppercase">{title}</p>
      <nav aria-label={title} className="mt-1 grid grid-cols-2 gap-x-3">
        {children}
      </nav>
    </div>
  )
}
