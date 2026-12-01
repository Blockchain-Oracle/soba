'use client'

import type { GlassView } from '@soba/core'
import { type ReactNode, useEffect, useId, useRef } from 'react'
import { Lens } from '@/components/lens/lens'
import { cn } from '@/lib/utils'

/** The G2 lens outline in unit coordinates (0–1 across its own box). */
const OUTLINE: [string, ...number[]][] = [
  ['M', 0.2, 0.02],
  ['C', 0.45, -0.01, 0.7, -0.005, 0.84, 0.03],
  ['C', 0.96, 0.07, 1.0, 0.22, 1.0, 0.4],
  ['C', 1.0, 0.62, 0.95, 0.86, 0.74, 0.96],
  ['C', 0.6, 1.01, 0.4, 1.01, 0.26, 0.96],
  ['C', 0.06, 0.88, 0.0, 0.62, 0.0, 0.42],
  ['C', 0.0, 0.2, 0.06, 0.05, 0.2, 0.02],
]

/** The outline placed in a box, as an SVG path. */
function outline(x: number, y: number, w: number, h: number, digits: number) {
  const point = (v: number, i: number) => (i % 2 ? y + v * h : x + v * w).toFixed(digits)
  return `${OUTLINE.map(([c, ...n]) => c + n.map(point).join(' ')).join(' ')} Z`
}

/** The view's shape and the lens inside it, on a 1000-wide grid. */
const W = 1000
const H = 758
const LENS_W = 900
const LENS_H = LENS_W / 1.745
const LENS_X = (W - LENS_W) / 2
const LENS_Y = (H - LENS_H) / 2
const HUD_W = LENS_W * 0.8
const HUD_X = (W - HUD_W) / 2
const HUD_Y = LENS_Y + LENS_H * 0.49 - HUD_W / 4
const RIM = outline(LENS_X, LENS_Y, LENS_W, LENS_H, 1)
const RIM_UNIT = outline(LENS_X / W, LENS_Y / H, LENS_W / W, LENS_H / H, 4)
const pct = (n: number) => `${(n * 100).toFixed(2)}%`

/** One of the landing film's first-person clips, playing silently while its slide is up. */
export function Film({
  clip,
  focus = '50% 50%',
  playing,
  className,
}: {
  clip: string
  /** Which part of the clip stays in frame when it is cropped. */
  focus?: string
  playing: boolean
  className?: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    video.muted = true
    if (playing) void video.play().catch(() => {})
    else video.pause()
  }, [playing])
  return (
    <video
      ref={ref}
      className={className}
      style={{ objectPosition: focus }}
      src={`/film/${clip}-720.mp4`}
      poster={`/film/${clip}-720.avif`}
      muted
      playsInline
      loop
      preload="auto"
    />
  )
}

/**
 * What the wearer sees: the world soft outside the lens and sharp inside it,
 * with Sōba's screen as light on the glass. The screen is painted by the same
 * renderer the website's lens uses, from the view it is given.
 */
export function WearerView({
  clip,
  focus,
  view,
  moment,
  playing,
  className,
  children,
}: {
  clip: string
  focus?: string
  view: GlassView
  /** The time and the place, top left ("08:15", "hands full"). */
  moment: readonly [string, string]
  playing: boolean
  className?: string
  children?: ReactNode
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <div className={cn('dk-view', className)}>
      <div className="dk-frame">
        <Film clip={clip} focus={focus} playing={playing} className="dk-view-soft" />
        {/* The lens keeps its shape while the card around it takes whatever height the slide gives it. */}
        <div className="dk-lens-box">
          <div className="dk-view-sharp" style={{ clipPath: `url(#${id}-clip)` }}>
            <Film clip={clip} focus={focus} playing={playing} />
            <span className="dk-view-tint" />
          </div>
          <div
            className="dk-hud"
            style={{ left: pct(HUD_X / W), top: pct(HUD_Y / H), width: pct(HUD_W / W) }}
          >
            <Lens view={view} light bare />
          </div>
          <svg className="dk-view-rim" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
            <defs>
              <linearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--dk-rim)" stopOpacity="0.9" />
                <stop offset="0.5" stopColor="var(--dk-rim)" stopOpacity="0.28" />
                <stop offset="1" stopColor="var(--dk-rim)" stopOpacity="0.65" />
              </linearGradient>
              <filter id={`${id}-blur`}>
                <feGaussianBlur stdDeviation="10" />
              </filter>
              <clipPath id={`${id}-in`}>
                <path d={RIM} />
              </clipPath>
              <clipPath id={`${id}-clip`} clipPathUnits="objectBoundingBox">
                <path d={RIM_UNIT} />
              </clipPath>
            </defs>
            <path d={RIM} className="dk-rim-shadow" strokeWidth="10" filter={`url(#${id}-blur)`} />
            <path
              d={RIM}
              className="dk-rim-inner"
              strokeWidth="34"
              clipPath={`url(#${id}-in)`}
              filter={`url(#${id}-blur)`}
            />
            <path d={RIM} fill="none" stroke={`url(#${id}-edge)`} strokeWidth="2.4" />
          </svg>
        </div>
        <div className="dk-moment">
          <i />
          {moment[0]}
          <span>{moment[1]}</span>
        </div>
      </div>
      {children}
    </div>
  )
}
