'use client'

import { Menu, X } from 'lucide-react'
import { motion, useMotionValueEvent, useScroll } from 'motion/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { GithubMark } from '@/components/brand/github-mark'
import { LogoMark } from '@/components/brand/logo'
import { buttonClasses } from '@/components/ui/button'
import { Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer'
import { DOCS_URL, GITHUB_URL } from '@/lib/config'
import { LANDING_SECTIONS, ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { TickerStrip } from './ticker-strip'

/** Past this far down, scrolling on hides the bar (the film gets the whole screen); scrolling up brings it back. */
const HIDE_AFTER_PX = 160

/**
 * The landing's bar (21st.dev "Floating Glassmorphic Navbar with Morphing Pill
 * Indicator", reworked for the film): the live price banner across the top,
 * and under it one dark glass capsule floating over the picture. A pill slides
 * to the link you point at, or to the section on screen. While you scroll down
 * into the film it steps out of the way; any scroll up brings it back.
 */
export function SiteHeader() {
  const { scrollY } = useScroll()
  const [hidden, setHidden] = useState(false)
  const [open, setOpen] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const active = useSectionOnScreen()

  useMotionValueEvent(scrollY, 'change', (y) => {
    const before = scrollY.getPrevious() ?? 0
    const next = y > before && y > HIDE_AFTER_PX
    if (next !== hidden) setHidden(next)
  })

  const lit = hovered ?? active
  const onDemo = usePathname() === ROUTES.demo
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
          className="mx-auto flex h-14 max-w-[1080px] items-center justify-between gap-3 rounded-full border border-white/10 bg-[#0b0f0e]/70 pr-2 pl-5 shadow-[0_12px_40px_-14px_rgba(0,0,0,0.8)] backdrop-blur-xl"
        >
          <Link
            href="/"
            className="flex items-center gap-2.5 text-lg font-semibold tracking-[-0.03em] text-on-stage"
          >
            <LogoMark />
            Sōba
          </Link>

          <ul className="flex items-center gap-1 max-md:hidden" onPointerLeave={() => setHovered(null)}>
            {LANDING_SECTIONS.map((link) => {
              const on = lit === link.href
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active === link.href ? 'location' : undefined}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(link.href)}
                    onFocus={() => setHovered(link.href)}
                    onBlur={() => setHovered(null)}
                    className={cn(
                      'relative isolate flex h-9 items-center rounded-full px-3.5 text-sm font-medium transition-colors duration-200',
                      on ? 'text-on-stage' : 'text-on-stage-dim hover:text-on-stage',
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="landing-nav-pill"
                        aria-hidden
                        transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }}
                        className="absolute inset-0 -z-10 rounded-full bg-white/10"
                      />
                    )}
                    {link.label}
                  </Link>
                </li>
              )
            })}
            <li>
              <Link
                href={ROUTES.demo}
                aria-current={onDemo ? 'page' : undefined}
                className={cn(
                  'relative isolate flex h-9 items-center rounded-full px-3.5 text-sm font-medium transition-colors duration-200',
                  onDemo ? 'bg-white/10 text-on-stage' : 'text-on-stage-dim hover:text-on-stage',
                )}
              >
                Demo
              </Link>
            </li>
            {/* The docs live on their own site: a plain link, no section pill. */}
            <li>
              <a
                href={DOCS_URL}
                className="relative isolate flex h-9 items-center rounded-full px-3.5 text-sm font-medium text-on-stage-dim transition-colors duration-200 hover:text-on-stage"
              >
                Docs
              </a>
            </li>
          </ul>

          <div className="flex items-center gap-1.5">
            <a
              href={GITHUB_URL}
              aria-label="Sōba on GitHub"
              className="inline-flex size-10 items-center justify-center rounded-full text-on-stage-dim transition-colors hover:text-on-stage max-md:hidden"
            >
              <GithubMark className="size-[18px]" />
            </a>
            <Link
              href={ROUTES.signIn}
              className="inline-flex h-10 items-center rounded-full px-4 text-sm font-medium text-on-stage-dim transition-colors hover:text-on-stage max-md:hidden"
            >
              Sign in
            </Link>
            <Link
              href={ROUTES.try}
              className={buttonClasses('primary', 'sm', 'rounded-full px-4 max-[339px]:hidden')}
            >
              Try free
            </Link>
            <Drawer open={open} onOpenChange={setOpen}>
              <DrawerTrigger
                aria-label="Open menu"
                className="touch-target inline-flex size-10 items-center justify-center rounded-full text-on-stage transition-colors hover:bg-white/10 md:hidden"
              >
                <Menu className="size-5" strokeWidth={1.75} aria-hidden />
              </DrawerTrigger>
              <DrawerContent className="rounded-t-[20px] border-none bg-surface px-4 pb-[max(20px,env(safe-area-inset-bottom))]">
                <div className="flex items-center justify-between pt-2 pb-1">
                  <DrawerTitle className="text-sm font-medium text-muted-ink">Menu</DrawerTitle>
                  <DrawerClose
                    aria-label="Close menu"
                    className="inline-flex size-11 items-center justify-center rounded-[12px] text-muted-ink hover:bg-control"
                  >
                    <X className="size-5" strokeWidth={1.75} aria-hidden />
                  </DrawerClose>
                </div>
                <nav aria-label="Sections" className="flex flex-col">
                  {LANDING_SECTIONS.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className="flex h-14 items-center border-b border-hairline text-lg font-medium text-ink"
                    >
                      {link.label}
                    </Link>
                  ))}
                  <Link
                    href={ROUTES.demo}
                    onClick={() => setOpen(false)}
                    className="flex h-14 items-center border-b border-hairline text-lg font-medium text-ink"
                  >
                    Demo
                  </Link>
                  <a
                    href={DOCS_URL}
                    onClick={() => setOpen(false)}
                    className="flex h-14 items-center border-b border-hairline text-lg font-medium text-ink"
                  >
                    Docs
                  </a>
                </nav>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <Link
                    href={ROUTES.signIn}
                    onClick={() => setOpen(false)}
                    className={buttonClasses('secondary')}
                  >
                    Sign in
                  </Link>
                  <Link href={ROUTES.try} onClick={() => setOpen(false)} className={buttonClasses('primary')}>
                    Try free
                  </Link>
                </div>
              </DrawerContent>
            </Drawer>
          </div>
        </nav>
      </div>
    </motion.header>
  )
}

/** The landing section in the middle of the screen now, as its link ("/#film"), or null above the first. */
function useSectionOnScreen(): string | null {
  const [on, setOn] = useState<string | null>(null)
  useEffect(() => {
    const seen = new Map<string, boolean>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting)
        const first = LANDING_SECTIONS.find((s) => seen.get(s.href.slice(2)))
        setOn(first?.href ?? null)
      },
      // A section counts once it crosses the middle of the screen.
      { rootMargin: '-45% 0px -50% 0px' },
    )
    for (const s of LANDING_SECTIONS) {
      const el = document.getElementById(s.href.slice(2))
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [])
  return on
}
