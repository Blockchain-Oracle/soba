'use client'

import { Menu, X } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Logo } from '@/components/brand/logo'
import { buttonClasses } from '@/components/ui/command-button'
import { Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { LANDING_SECTIONS, ROUTES } from '@/lib/routes'

/**
 * Marketing bar (Kraken navigation): 64px, light, sticky. Mark and three
 * chapters on the left; theme, sign in and the one main action on the right.
 * Phones get the same destinations in a bottom sheet, within thumb reach.
 */
export function SiteHeader() {
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-40 border-b border-edge bg-panel/85 backdrop-blur-xl supports-[backdrop-filter]:bg-panel/70">
      <div className="mx-auto flex h-16 max-w-[1284px] items-center justify-between gap-4 px-4">
        <div className="flex items-center gap-8">
          <Logo />
          <nav aria-label="Sections" className="flex items-center gap-1 max-md:hidden">
            {LANDING_SECTIONS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-[10px] px-3 py-2 text-sm font-medium text-caption transition-colors duration-150 hover:bg-control hover:text-headline"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          <Link href={ROUTES.signIn} className={buttonClasses('ghost', 'sm', 'max-md:hidden')}>
            Sign in
          </Link>
          <Link href={ROUTES.demo} className={buttonClasses('primary', 'sm', 'max-[339px]:hidden')}>
            Try the demo
          </Link>
          <Drawer open={open} onOpenChange={setOpen}>
            <DrawerTrigger
              aria-label="Open menu"
              className="touch-target inline-flex size-9 items-center justify-center rounded-[12px] text-headline transition-colors hover:bg-control md:hidden"
            >
              <Menu className="size-5" strokeWidth={1.75} aria-hidden />
            </DrawerTrigger>
            <DrawerContent className="rounded-t-[20px] border-none bg-panel px-4 pb-[max(20px,env(safe-area-inset-bottom))]">
              <div className="flex items-center justify-between pt-2 pb-1">
                <DrawerTitle className="text-sm font-medium text-caption">Menu</DrawerTitle>
                <DrawerClose
                  aria-label="Close menu"
                  className="inline-flex size-11 items-center justify-center rounded-[12px] text-caption hover:bg-control"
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
                    className="flex h-14 items-center border-b border-edge text-lg font-medium text-headline"
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <Link
                  href={ROUTES.signIn}
                  onClick={() => setOpen(false)}
                  className={buttonClasses('secondary')}
                >
                  Sign in
                </Link>
                <Link href={ROUTES.demo} onClick={() => setOpen(false)} className={buttonClasses('primary')}>
                  Try the demo
                </Link>
              </div>
            </DrawerContent>
          </Drawer>
        </div>
      </div>
    </header>
  )
}
