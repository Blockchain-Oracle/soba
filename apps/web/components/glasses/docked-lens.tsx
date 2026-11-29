'use client'

import { Glasses, Minus } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { authClient, isGuest } from '@/lib/auth-client'
import { ROUTES } from '@/lib/routes'
import { useMediaQuery } from '@/lib/use-media-query'
import { Temple } from './glasses-home'
import { useGlasses } from './glasses-provider'

const OPEN_KEY = 'soba.dock.open'

/**
 * Off Home, the glasses stay in view: a small lens docked bottom-right with
 * the temple pads and Talk, so a trade placed on Markets or a shortcut tested
 * in Automate visibly lands on the lens. It folds to a pill; Home shows them
 * large instead, and phones reach them from the tab bar.
 */
export function DockedLens() {
  const glasses = useGlasses()
  const pathname = usePathname()
  const phone = useMediaQuery('(max-width: 1023px)')
  const member = !isGuest(authClient.useSession().data?.user)
  const [open, setOpen] = useState(true)
  useEffect(() => {
    try {
      setOpen(localStorage.getItem(OPEN_KEY) !== '0')
    } catch {}
  }, [])
  const remember = (next: boolean) => {
    setOpen(next)
    try {
      localStorage.setItem(OPEN_KEY, next ? '1' : '0')
    } catch {}
  }

  if (!glasses || phone || pathname === ROUTES.app) return null

  if (!open)
    return (
      <button
        type="button"
        onClick={() => remember(true)}
        className="fixed right-5 bottom-5 z-40 flex items-center gap-2 rounded-full bg-surface px-4 py-2.5 text-sm font-medium text-ink shadow-lg ring-1 ring-hairline hover:bg-raised"
      >
        <Glasses className="size-4" aria-hidden />
        Your glasses
      </button>
    )

  return (
    <section
      aria-label="Your glasses"
      className="fixed right-5 bottom-5 z-40 flex w-[340px] flex-col gap-2 rounded-2xl bg-surface p-3 shadow-xl ring-1 ring-hairline"
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-ink">
          <Glasses className="size-3.5" aria-hidden />
          Your glasses
        </span>
        <button
          type="button"
          onClick={() => remember(false)}
          aria-label="Fold the glasses away"
          className="rounded-md p-1 text-muted-ink hover:bg-control hover:text-ink"
        >
          <Minus className="size-4" aria-hidden />
        </button>
      </div>
      <div className="rounded-xl [background:var(--soba-stage)] p-2">
        <Lens view={glasses.view} empty={['Connecting to Sōba...']} />
      </div>
      <Temple glasses={glasses} member={member} compact />
    </section>
  )
}
