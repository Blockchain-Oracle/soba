'use client'

import type { Mode } from '@soba/core'
import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { buttonClasses } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { authClient, isGuest } from '@/lib/auth-client'
import { useMe, useSetMode } from '@/lib/queries'
import { cn } from '@/lib/utils'

/** Sōba's two worlds, one word each, on every surface (N1). Provider names live in connect flows only. */
export const MODE_NAME: Record<Mode, string> = { live: 'Real', test: 'Demo' }

export function otherMode(mode: Mode): Mode {
  return mode === 'live' ? 'test' : 'live'
}

/** One press to view the other mode, for screens that are empty here but not there. */
export function ShowModeButton({
  mode,
  variant = 'secondary',
}: {
  mode: Mode
  variant?: 'primary' | 'secondary'
}) {
  const setMode = useSetMode()
  return (
    <button
      type="button"
      onClick={() => setMode.mutate(mode)}
      disabled={setMode.isPending}
      className={buttonClasses(variant, 'sm')}
    >
      Show {MODE_NAME[mode]}
    </button>
  )
}

/** What each network holds, in a few words, for the picker. */
const MODE_LINE: Record<Mode, string> = {
  live: 'Your real accounts and money',
  test: 'Each app’s demo money · nothing real moves',
}

/**
 * Real or Demo for the whole account: the website, the glasses and
 * Telegram all follow it. Demo is the one violet in the product, always
 * with its word; Real is neutral. The other world sits in a menu.
 */
export function ModeSwitch({ className }: { className?: string }) {
  const me = useMe()
  const setMode = useSetMode()
  const session = authClient.useSession()
  const mode = me.data?.viewMode ?? 'live'
  // Say the switch out loud once it lands, from here or from any "Show Practice" button.
  const [said, setSaid] = useState('')
  const previous = useRef<Mode | null>(null)
  useEffect(() => {
    if (!me.data) return
    if (previous.current && previous.current !== mode) setSaid(`Now showing ${MODE_NAME[mode]} accounts`)
    previous.current = mode
  }, [me.data, mode])
  // A sandbox guest holds one practice account and nothing Real: no world to switch to.
  if (isGuest(session.data?.user))
    return (
      <span
        className={cn(
          'flex h-9 items-center gap-2 rounded-full bg-practice-soft px-3 text-sm font-medium text-practice max-sm:h-8 max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-xs',
          className,
        )}
      >
        <span aria-hidden className="size-2 rounded-full bg-practice" />
        Demo
      </span>
    )
  // Until the account says which world it's in, name neither: a flash of "Real" in Demo misleads.
  if (!me.data)
    return (
      <span
        aria-hidden
        className={cn(
          'h-9 w-[78px] animate-pulse rounded-full bg-control max-sm:h-8 max-sm:w-[68px]',
          className,
        )}
      />
    )
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Network: ${MODE_NAME[mode]}. Change`}
          className={cn(
            'flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors max-sm:h-8 max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-xs',
            mode === 'test'
              ? 'bg-practice-soft text-practice hover:bg-practice-soft/80'
              : 'bg-control text-ink hover:bg-control-hover',
            className,
          )}
        >
          <span
            aria-hidden
            className={cn('size-2 rounded-full', mode === 'test' ? 'bg-practice' : 'bg-faint')}
          />
          {MODE_NAME[mode]}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuRadioGroup value={mode} onValueChange={(value) => setMode.mutate(value as Mode)}>
            {(['live', 'test'] as const).map((m) => (
              <DropdownMenuRadioItem key={m} value={m} className="items-start py-2">
                <span className="flex flex-col">
                  <span className="flex items-center gap-2 font-medium text-ink">
                    <span
                      aria-hidden
                      className={cn('size-2 rounded-full', m === 'test' ? 'bg-practice' : 'bg-faint')}
                    />
                    {MODE_NAME[m]}
                  </span>
                  <span className="pl-4 text-xs text-muted-ink">{MODE_LINE[m]}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <span role="status" className="sr-only">
        {said}
      </span>
    </>
  )
}
