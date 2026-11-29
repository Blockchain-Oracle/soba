'use client'

import { DEMO_WALLET_NAME, VENUES, type VenueId } from '@soba/core'
import Image from 'next/image'
import { useState } from 'react'
import { LogoMark } from '@/components/brand/logo'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'

const SIZE = { xs: 16, sm: 20, md: 28, lg: 36, xl: 44 } as const
export type IconSize = keyof typeof SIZE

/** Hyperliquid's own coin icons (the same source as the prices). */
const coinIconUrl = (symbol: string) => `https://app.hyperliquid.xyz/coins/${encodeURIComponent(symbol)}.svg`

/**
 * A coin's icon, round, with a lettered disc when there is none. `src` overrides
 * the source (a market's picture, a token list's logo).
 */
export function AssetIcon({
  symbol,
  src,
  size = 'md',
  className,
}: {
  symbol: string
  src?: string | null
  size?: IconSize
  className?: string
}) {
  const [broken, setBroken] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const px = SIZE[size]
  const url = src === undefined ? coinIconUrl(symbol) : src
  if (!url || broken) {
    return (
      <span
        aria-hidden
        style={{ width: px, height: px, fontSize: Math.max(9, Math.round(px * 0.42)) }}
        className={cn(
          'grid shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-accent-ink',
          className,
        )}
      >
        {symbol.replace(/^k(?=[A-Z])/, '').slice(0, 1)}
      </span>
    )
  }
  return (
    // biome-ignore lint/performance/noImgElement: small remote icons from the venue; nothing to optimise
    <img
      src={url}
      alt=""
      width={px}
      height={px}
      loading="lazy"
      onError={() => setBroken(true)}
      onLoad={() => setLoaded(true)}
      // Once drawn, a light disc behind the icon on the dark page: some venue icons
      // are dark marks on transparency (ETH) and vanish on a dark card. Until
      // then the quiet placeholder grey.
      className={cn('shrink-0 rounded-full bg-control object-cover', loaded && 'bg-ink', className)}
    />
  )
}

/** An app's own logo, on a rounded tile. */
export function VenueLogo({
  venue,
  size = 'md',
  className,
  custody,
}: {
  venue: VenueId
  size?: IconSize
  className?: string
  /** `server`: the Sōba demo wallet, shown with Sōba's mark rather than the app whose slot it fills. */
  custody?: 'server'
}) {
  const px = SIZE[size]
  if (custody === 'server')
    return (
      <span
        role="img"
        aria-label={DEMO_WALLET_NAME}
        style={{ width: px, height: px }}
        className={cn('inline-flex shrink-0', className)}
      >
        <LogoMark className="size-full" />
      </span>
    )
  return (
    <Image
      src={VENUE_LOGOS[venue]}
      alt={VENUES[venue].name}
      width={px}
      height={px}
      className={cn('shrink-0 object-cover', px >= 28 ? 'rounded-sm' : 'rounded-xs', className)}
    />
  )
}
