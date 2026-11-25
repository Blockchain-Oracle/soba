'use client'

import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useSyncExternalStore } from 'react'
import { cn } from '@/lib/utils'

// Adapted from 21st.dev "Theme Toggle" (@serayudigital): one button that cycles
// light → dark → system, its icon showing the current choice. Wired to next-themes.

const CYCLE = ['light', 'dark', 'system'] as const
type Choice = (typeof CYCLE)[number]

const LABEL: Record<Choice, string> = { light: 'Light', dark: 'Dark', system: 'Match system' }

/** The theme is only known in the browser; render a neutral icon on the server. */
const subscribe = () => () => {}
const useMounted = () =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme()
  const mounted = useMounted()
  const current: Choice = mounted && (theme === 'light' || theme === 'dark') ? theme : 'system'
  const next = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length]!
  const Icon = current === 'light' ? Sun : current === 'dark' ? Moon : Monitor

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Theme: ${LABEL[current]}. Switch to ${LABEL[next].toLowerCase()}.`}
      title={`Theme: ${LABEL[current]}`}
      className={cn(
        'touch-target inline-flex size-9 shrink-0 items-center justify-center rounded-[12px] text-caption transition-colors duration-150 hover:bg-control hover:text-headline',
        className,
      )}
    >
      <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
    </button>
  )
}
