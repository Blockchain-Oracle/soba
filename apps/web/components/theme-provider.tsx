'use client'

import { ThemeProvider as NextThemesProvider } from 'next-themes'
import type { ReactNode } from 'react'

/**
 * Light, dark or the system's choice. The theme is written to <html data-theme>
 * by a tiny script before the first paint, so there is no flash, and Tailwind's
 * `dark:` variant follows the same attribute.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="data-theme"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      // The server's copy of the anti-flash script runs before first paint. A copy
      // React draws in the browser never runs, so it is marked as data there: React
      // 19 warns about executable scripts rendered on the client.
      scriptProps={{ type: typeof window === 'undefined' ? undefined : 'application/json' }}
    >
      {children}
    </NextThemesProvider>
  )
}
