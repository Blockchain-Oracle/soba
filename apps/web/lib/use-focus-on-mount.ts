'use client'

import { useEffect, useRef } from 'react'

/** Focus an element once when it appears (a new step's heading), so keyboards and screen readers follow. */
export function useFocusOnMount<T extends HTMLElement>(enabled = true) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (enabled) ref.current?.focus({ preventScroll: false })
  }, [enabled])
  return ref
}
