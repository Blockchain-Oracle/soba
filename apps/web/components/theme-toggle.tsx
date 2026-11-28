'use client'

import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { applyTheme, readTheme, type Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

/**
 * One tap between dark and light. The icon shows where the tap goes (sun in
 * dark, moon in light); every toggle on the page follows the same choice,
 * which this browser remembers.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>('dark')
  useEffect(() => {
    setTheme(readTheme())
    const follow = (e: Event) => setTheme((e as CustomEvent<Theme>).detail)
    window.addEventListener('soba-theme', follow)
    return () => window.removeEventListener('soba-theme', follow)
  }, [])
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  return (
    <button
      type="button"
      onClick={() => applyTheme(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className={cn(
        'inline-flex size-10 items-center justify-center rounded-full text-muted-ink transition-colors hover:bg-control hover:text-ink',
        className,
      )}
    >
      {theme === 'dark' ? (
        <Sun className="size-[18px]" strokeWidth={1.75} aria-hidden />
      ) : (
        <Moon className="size-[18px]" strokeWidth={1.75} aria-hidden />
      )}
    </button>
  )
}
