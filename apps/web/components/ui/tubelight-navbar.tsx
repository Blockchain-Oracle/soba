'use client'

/**
 * Tubelight Navbar by @ayushmxxn (21st.dev), adapted for Sōba:
 * - active tab follows the URL (works with back/forward and deep links)
 * - the "lamp" is phosphor green, like the lens
 * - desktop: sits inside the header bar; phone: a bottom tab bar with labels and
 *   safe-area padding, like a native app
 * - motion/react instead of framer-motion
 */

import type { LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

export interface NavItem {
  name: string
  url: string
  icon: LucideIcon
}

function isActive(pathname: string, url: string): boolean {
  return url === '/app' ? pathname === '/app' : pathname === url || pathname.startsWith(`${url}/`)
}

export function NavBar({ items, className }: { items: NavItem[]; className?: string }) {
  const pathname = usePathname()

  return (
    <nav
      aria-label="Main"
      className={cn(
        'fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[max(env(safe-area-inset-bottom),14px)] md:static md:px-0 md:pb-0',
        className,
      )}
    >
      <div className="flex items-center gap-1 rounded-full border border-edge bg-canvas/80 p-1 backdrop-blur-lg max-md:shadow-[0_8px_32px_rgba(0,0,0,0.5)]">
        {items.map((item) => {
          const Icon = item.icon
          const active = isActive(pathname, item.url)
          return (
            <Link
              key={item.name}
              href={item.url}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex cursor-pointer flex-col items-center gap-0.5 rounded-full px-5 py-1.5 text-[15px] tracking-[-0.01em] transition-colors md:flex-row md:py-2',
                active ? 'text-headline' : 'text-caption hover:text-headline',
              )}
            >
              <Icon aria-hidden className="size-[18px] md:hidden" strokeWidth={2} />
              <span className="text-[11px] md:text-[15px]">{item.name}</span>
              {active && (
                <motion.div
                  layoutId="soba-lamp"
                  className="absolute inset-0 -z-10 w-full rounded-full bg-command/10"
                  initial={false}
                  transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                >
                  <div className="absolute -top-2 left-1/2 h-1 w-8 -translate-x-1/2 rounded-t-full bg-command">
                    <div className="absolute -top-2 -left-2 h-6 w-12 rounded-full bg-command/20 blur-md" />
                    <div className="absolute -top-1 h-6 w-8 rounded-full bg-command/20 blur-md" />
                    <div className="absolute top-0 left-2 size-4 rounded-full bg-command/20 blur-sm" />
                  </div>
                </motion.div>
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
