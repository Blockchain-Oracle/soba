'use client'

import { Menu } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ShinyButton } from '@/components/ui/shiny-button'
import { useSidebar } from '@/components/ui/sidebar'
import { SiriOrb } from '@/components/ui/siri-orb'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { isActive, type NavItem, TAB_BAR } from './nav'
import { useShell } from './shell-state'

function Tab({ item }: { item: NavItem }) {
  const pathname = usePathname()
  const active = isActive(pathname, item.href)
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-2xs font-medium',
        active ? 'text-accent-ink' : 'text-muted-ink',
      )}
    >
      <item.icon className="size-5" strokeWidth={active ? 2.1 : 1.75} aria-hidden />
      {item.label}
    </Link>
  )
}

/**
 * Phones: the main tabs with Ask Sōba (its orb, the same brain as the glasses)
 * in the middle. "More" opens the sidebar as a sheet: every page, Live or
 * Practice, Finish setup and the theme.
 */
export function MobileNav() {
  const { openAsk, source } = useShell()
  const { setOpenMobile } = useSidebar()
  const tabs = source === 'demo' ? [{ ...TAB_BAR[0]!, href: ROUTES.demo }] : TAB_BAR
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-hairline bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      {tabs.slice(0, 2).map((item) => (
        <Tab key={item.href} item={item} />
      ))}
      {tabs.length < 2 && <span aria-hidden />}
      <div className="flex items-center justify-center">
        <ShinyButton
          onClick={() => openAsk()}
          aria-label="Ask Sōba"
          className="size-12 justify-center rounded-full"
        >
          <SiriOrb size={26} />
        </ShinyButton>
      </div>
      {tabs.slice(2, 3).map((item) => (
        <Tab key={item.href} item={item} />
      ))}
      {tabs.length < 3 && <span aria-hidden />}
      <button
        type="button"
        onClick={() => setOpenMobile(true)}
        className="flex h-16 flex-col items-center justify-center gap-1 text-2xs font-medium text-muted-ink"
      >
        <Menu className="size-5" strokeWidth={1.75} aria-hidden />
        More
      </button>
    </nav>
  )
}
