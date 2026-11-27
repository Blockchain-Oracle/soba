'use client'

import dynamic from 'next/dynamic'
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react'
import { ResponsiveDialog } from '@/components/ui/responsive-dialog'
import { Skeleton } from '@/components/ui/skeleton'

const AddMoneyFlow = dynamic(() => import('./add-money-flow'), {
  ssr: false,
  loading: () => (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-16 rounded-xl" />
      <Skeleton className="h-14 rounded-xl" />
    </div>
  ),
})

const AddMoneyContext = createContext<((connectionId: string) => void) | null>(null)

/**
 * Add money opens from anywhere it's the fix (`36-money-readiness.md` §6): an
 * app's header, a readiness line, Home's chips, the first-run list, the trade
 * and bet tickets. One window, on the app it was opened for.
 */
export function AddMoneyProvider({ children }: { children: ReactNode }) {
  const [connectionId, setConnectionId] = useState<string | null>(null)
  const open = useCallback((id: string) => setConnectionId(id), [])
  const close = useCallback(() => setConnectionId(null), [])
  const value = useMemo(() => open, [open])
  return (
    <AddMoneyContext.Provider value={value}>
      {children}
      <ResponsiveDialog
        open={connectionId !== null}
        onOpenChange={(next) => !next && close()}
        title="Add money"
        description="Where your money is, and the ways to get more there"
        size="md"
      >
        {connectionId && <AddMoneyFlow key={connectionId} connectionId={connectionId} onClose={close} />}
      </ResponsiveDialog>
    </AddMoneyContext.Provider>
  )
}

/** Opens Add money on one app; null outside the signed-in app (the demo). */
export function useAddMoney(): ((connectionId: string) => void) | null {
  return useContext(AddMoneyContext)
}
