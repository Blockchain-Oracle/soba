'use client'

import { useSyncExternalStore } from 'react'

/**
 * True once the visitor has done anything at all: moved the pointer, touched,
 * scrolled or pressed a key. Heavy extras (the 3D glasses) wait for this, so a
 * page that is only loading, or only being measured, stays light and quick.
 */
const EVENTS = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown'] as const

let interacted = false
const listeners = new Set<() => void>()

function markInteracted() {
  if (interacted) return
  interacted = true
  for (const event of EVENTS) window.removeEventListener(event, markInteracted, true)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!interacted && listeners.size === 1) {
    for (const event of EVENTS)
      window.addEventListener(event, markInteracted, { capture: true, passive: true })
  }
  return () => listeners.delete(listener)
}

export function useAfterInteraction(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => interacted,
    () => false,
  )
}
