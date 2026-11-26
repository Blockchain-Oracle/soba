'use client'

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react'

const KEY = 'soba.hideBalances'

const PrivacyContext = createContext<{ hidden: boolean; toggle: () => void }>({
  hidden: false,
  toggle: () => {},
})

/**
 * Hide balances (the eye in the top bar): for screen sharing and filming. Kept
 * on this device only. Prices and percentages stay visible; amounts of money don't.
 */
export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(KEY) === '1')
    } catch {
      // Storage can be blocked; balances simply show.
    }
  }, [])
  const toggle = useCallback(() => {
    setHidden((h) => {
      try {
        localStorage.setItem(KEY, h ? '0' : '1')
      } catch {}
      return !h
    })
  }, [])
  return <PrivacyContext.Provider value={{ hidden, toggle }}>{children}</PrivacyContext.Provider>
}

export const usePrivacy = () => useContext(PrivacyContext)
