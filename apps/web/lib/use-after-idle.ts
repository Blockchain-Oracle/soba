'use client'

import { useEffect, useState } from 'react'

/**
 * True once the page has loaded and the browser has a quiet moment. Heavy
 * work that is not needed to read or type (the 3D glasses compile their
 * shaders on the first frame) waits for this, so it never blocks a tap.
 */
export function useAfterIdle(timeoutMs = 1200): boolean {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancel = () => {}
    // The DOM types say it always exists; Safari disagrees.
    const idle = (window as { requestIdleCallback?: Window['requestIdleCallback'] }).requestIdleCallback
    const schedule = () => {
      if (idle) {
        const id = idle(() => setReady(true), { timeout: timeoutMs })
        cancel = () => window.cancelIdleCallback(id)
      } else {
        // Safari has no requestIdleCallback: a short pause after load does the same job.
        const id = window.setTimeout(() => setReady(true), 250)
        cancel = () => window.clearTimeout(id)
      }
    }
    if (document.readyState === 'complete') {
      schedule()
    } else {
      window.addEventListener('load', schedule, { once: true })
      cancel = () => window.removeEventListener('load', schedule)
    }
    return () => cancel()
  }, [timeoutMs])

  return ready
}
