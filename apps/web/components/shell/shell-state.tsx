'use client'

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { Source } from '@/lib/queries'

interface ShellState {
  /** Whose numbers the shell shows: the signed-in account, or the public demo. */
  source: Source
  askOpen: boolean
  /** Open Ask Sōba, optionally with a question already asked. */
  openAsk: (question?: string) => void
  closeAsk: () => void
  /** A question handed over by a chip or a page ("Ask about this position"). */
  pendingQuestion: string | null
  takePendingQuestion: () => string | null
  commandOpen: boolean
  setCommandOpen: (open: boolean) => void
}

const ShellContext = createContext<ShellState | null>(null)

/**
 * The shell's shared state: Ask Sōba and the command menu. The sidebar keeps
 * its own (shadcn's SidebarProvider; see app-shell).
 */
export function ShellStateProvider({ source, children }: { source: Source; children: ReactNode }) {
  const [askOpen, setAskOpen] = useState(false)
  const [pendingQuestion, setPending] = useState<string | null>(null)
  const [commandOpen, setCommandOpen] = useState(false)

  const openAsk = useCallback((question?: string) => {
    if (question) setPending(question)
    setCommandOpen(false)
    setAskOpen(true)
  }, [])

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
        setAskOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const value = useMemo<ShellState>(
    () => ({
      source,
      askOpen,
      openAsk,
      closeAsk: () => setAskOpen(false),
      pendingQuestion,
      takePendingQuestion: () => {
        const q = pendingQuestion
        setPending(null)
        return q
      },
      commandOpen,
      setCommandOpen,
    }),
    [source, askOpen, openAsk, pendingQuestion, commandOpen],
  )
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
}

export function useShell(): ShellState {
  const state = useContext(ShellContext)
  if (!state) throw new Error('useShell outside the app shell')
  return state
}
