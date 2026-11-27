'use client'

import { RootProvider } from 'fumadocs-ui/provider/next'
import type { ReactNode } from 'react'
import SearchDialog from './search'

/** Night by default, like the app, with a light theme a switch away; search runs over a prebuilt index. */
export function Provider({ children }: { children: ReactNode }) {
  return (
    <RootProvider search={{ SearchDialog }} theme={{ defaultTheme: 'dark', enableSystem: true }}>
      {children}
    </RootProvider>
  )
}
