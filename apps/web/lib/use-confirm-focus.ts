'use client'

import { useEffect, useRef } from 'react'

/**
 * Inline "Are you sure?" panels replace the button that opened them, so focus
 * would fall to the page. This moves it to the confirm button on open and
 * back to the trigger on cancel, for keyboard and screen-reader users.
 */
export function useConfirmFocus(confirming: boolean) {
  const trigger = useRef<HTMLButtonElement>(null)
  const confirm = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (confirming) confirm.current?.focus()
    else if (wasOpen.current) trigger.current?.focus()
    wasOpen.current = confirming
  }, [confirming])
  return { trigger, confirm }
}
