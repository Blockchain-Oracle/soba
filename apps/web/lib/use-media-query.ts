'use client'

import { useSyncExternalStore } from 'react'

/** True when the media query matches; false during server render. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/**
 * The visitor asked for less motion. Hydration-safe (unlike reading the media
 * query during the first render): the server's animated markup hydrates first,
 * then the page switches to the still version.
 */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)')
}
