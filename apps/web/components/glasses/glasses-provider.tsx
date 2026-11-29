'use client'

import { createContext, type ReactNode, useContext } from 'react'
import { useVirtualGlasses, type VirtualGlasses } from '@/components/sandbox/use-virtual-glasses'

const GlassesContext = createContext<VirtualGlasses | null>(null)

/**
 * The website's own glasses, one per tab: the real lens (glass-format's
 * Navigator) on the account's live socket, the same session a G2 has. It sits
 * in the app's frame so moving between pages never drops it: Home shows it
 * large, other pages dock it, and every page's actions land on it.
 */
export function GlassesProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const glasses = useVirtualGlasses(enabled)
  return <GlassesContext.Provider value={enabled ? glasses : null}>{children}</GlassesContext.Provider>
}

/** The website's glasses, or null outside the app (or while signed out). */
export function useGlasses(): VirtualGlasses | null {
  return useContext(GlassesContext)
}
