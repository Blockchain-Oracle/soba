'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

const SIZE = { sm: 32, md: 44, lg: 64 } as const

/** An event's own picture from Polymarket (a plain tile when it has none or it fails to load). */
export function BetImage({
  src,
  size = 'md',
  className,
}: {
  src: string | null
  size?: keyof typeof SIZE
  className?: string
}) {
  const [broken, setBroken] = useState(false)
  const px = SIZE[size]
  const box = cn('shrink-0 bg-control', size === 'lg' ? 'rounded-md' : 'rounded-sm', className)
  if (!src || broken) return <span aria-hidden className={box} style={{ width: px, height: px }} />
  return (
    // biome-ignore lint/performance/noImgElement: Polymarket's own event pictures; nothing to optimise
    <img
      src={src}
      alt=""
      width={px}
      height={px}
      loading="lazy"
      onError={() => setBroken(true)}
      className={cn(box, 'object-cover')}
    />
  )
}
