'use client'

import { useEffect, useState } from 'react'

/** Whether this browser can draw WebGL: null until checked after mount (so server and client agree). */
export function useWebGL(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null)
  useEffect(() => {
    try {
      const canvas = document.createElement('canvas')
      setOk(Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl')))
    } catch {
      setOk(false)
    }
  }, [])
  return ok
}
