'use client'

import { usePathname, useRouter } from 'next/navigation'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { Source } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'

interface ShellState {
  /** Whose numbers the shell shows: the signed-in account, or the public demo. */
  source: Source
  /**
   * Talk to your glasses: Home's glasses take it (there is no chat). With a
   * question, it's said to the glasses at once; without, "Type to your glasses"
   * gets the keyboard. From another page, Home opens first.
   */
  openAsk: (question?: string) => void
  /** When openAsk was last called: Home's glasses act on each new one. */
  talkAt: number
  /** A question handed over by a chip or a page ("Ask about this position"). */
  pendingQuestion: string | null
  takePendingQuestion: () => string | null
  commandOpen: boolean
  setCommandOpen: (open: boolean) => void
}

const ShellContext = createContext<ShellState | null>(null)

/**
 * The shell's shared state: Ask Sōba and the command menu. The sidebar keeps
 * its own (the SidebarProvider; see app-shell).
 */
export function ShellStateProvider({ source, children }: { source: Source; children: ReactNode }) {
  const [pendingQuestion, setPending] = useState<string | null>(null)
  const [commandOpen, setCommandOpen] = useState(false)
  const [talkAt, setTalkAt] = useState(0)
  const router = useRouter()
  const pathname = usePathname()

  const openAsk = useCallback(
    (question?: string) => {
      setPending(question ?? null)
      setCommandOpen(false)
      setTalkAt(Date.now())
      if (pathname !== ROUTES.app) router.push(ROUTES.app)
    },
    [pathname, router],
  )

  // ⌘K opens the command menu, ⌘J opens Ask Sōba, from anywhere in the app.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      const key = event.key.toLowerCase()
      if (key === 'k') {
        event.preventDefault()
        setCommandOpen((open) => !open)
      } else if (key === 'j') {
        event.preventDefault()
        openAsk()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openAsk])

  const value = useMemo<ShellState>(
    () => ({
      source,
      openAsk,
      pendingQuestion,
      takePendingQuestion: () => {
        const q = pendingQuestion
        setPending(null)
        return q
      },
      commandOpen,
      setCommandOpen,
      talkAt,
    }),
    [source, openAsk, pendingQuestion, commandOpen, talkAt],
  )
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
}

export function useShell(): ShellState {
  const state = useContext(ShellContext)
  if (!state) throw new Error('useShell outside the app shell')
  return state
}
