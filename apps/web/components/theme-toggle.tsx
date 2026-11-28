'use client'

import { Moon, Sun } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useId, useState } from 'react'
import { applyTheme, readTheme, type Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

const MODES: { theme: Theme; label: string; Icon: typeof Sun }[] = [
  { theme: 'light', label: 'Light', Icon: Sun },
  { theme: 'dark', label: 'Dark', Icon: Moon },
]

/**
 * The look, as a two-way switch (21st.dev bundui/switch8, both icons kept):
 * sun and moon side by side, a thumb sliding under the one that is on, so the
 * current mode is always visible. Every switch on the page follows the same
 * choice, which this browser remembers.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>('dark')
  const thumb = useId()
  useEffect(() => {
    setTheme(readTheme())
    const follow = (e: Event) => setTheme((e as CustomEvent<Theme>).detail)
    window.addEventListener('soba-theme', follow)
    return () => window.removeEventListener('soba-theme', follow)
  }, [])
  return (
    <div
      role="radiogroup"
      aria-label="Colour mode"
      className={cn(
        'relative inline-flex h-9 items-center rounded-full border border-hairline bg-sunken p-0.5',
        className,
      )}
    >
      {MODES.map(({ theme: mode, label, Icon }) => {
        const on = theme === mode
        return (
          // biome-ignore lint/a11y/useSemanticElements: a two-option radio group drawn as one switch
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${label} mode`}
            title={`${label} mode`}
            onClick={() => {
              if (!on) applyTheme(mode)
            }}
            className={cn(
              'relative z-10 inline-flex size-8 items-center justify-center rounded-full transition-colors',
              on ? 'text-ink' : 'text-faint hover:text-muted-ink',
            )}
          >
            {on && (
              <motion.span
                layoutId={thumb}
                aria-hidden
                transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[var(--soba-shadow-sm)] ring-1 ring-hairline"
              />
            )}
            <Icon className="size-[15px]" strokeWidth={1.9} aria-hidden />
          </button>
        )
      })}
    </div>
  )
}
