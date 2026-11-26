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

/** What the account modes are called on the website. */
export const MODE_NAME: Record<Mode, string> = { live: 'Mainnet', test: 'Testnet' }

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
const MODE_LINE: Record<Mode, string> = { live: 'Your real accounts', test: 'Test money, no risk' }

/**
 * Mainnet or Testnet for the whole account (the dashboard, the apps list and
 * the glasses all follow it; each app keeps a login on both). A network
 * picker like a wallet's: the current one in a pill with its colour (green
 * for real money, amber for test money), the other one in a menu.
 */
export function ModeSwitch({ className }: { className?: string }) {
  const me = useMe()
  const setMode = useSetMode()
  const session = authClient.useSession()
  const mode = me.data?.viewMode ?? 'live'
  // Say the switch out loud once it lands, from here or from any "Show Testnet" button.
  const [said, setSaid] = useState('')
  const previous = useRef<Mode | null>(null)
  useEffect(() => {
    if (!me.data) return
    if (previous.current && previous.current !== mode) setSaid(`Now showing ${MODE_NAME[mode]} accounts`)
    previous.current = mode
  }, [me.data, mode])
  // A sandbox guest holds one practice account and nothing on Mainnet: no network to switch to.
  if (isGuest(session.data?.user))
    return (
      <span
        className={cn(
          'flex h-9 items-center gap-2 rounded-full bg-warn-soft px-3 text-sm font-medium text-warn max-sm:h-8 max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-xs',
          className,
        )}
      >
        <span aria-hidden className="size-2 rounded-full bg-warn" />
        Sandbox
      </span>
    )
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Network: ${MODE_NAME[mode]}. Change`}
          className={cn(
            'flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors max-sm:h-8 max-sm:gap-1.5 max-sm:px-2.5 max-sm:text-xs',
            mode === 'test'
              ? 'bg-warn-soft text-warn hover:bg-warn-soft/80'
              : 'bg-control text-ink hover:bg-control-hover',
            className,
          )}
        >
          <span aria-hidden className={cn('size-2 rounded-full', mode === 'test' ? 'bg-warn' : 'bg-up')} />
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
                      className={cn('size-2 rounded-full', m === 'test' ? 'bg-warn' : 'bg-up')}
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
