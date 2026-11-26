'use client'

import { motion, useReducedMotion } from 'motion/react'
import { type ReactNode, useState } from 'react'
import { cn } from '@/lib/utils'
import { Money } from './money'

/** Slices in fixed order (never by rank): the first six take the series colours, the rest fold into "Other". */
export const SERIES = [1, 2, 3, 4, 5, 6].map((n) => `var(--soba-series-${n})`)
const OTHER_COLOR = 'var(--soba-muted)'
const EASE = [0.16, 1, 0.3, 1] as const

export interface Slice {
  key: string
  label: string
  valueUsd: number
  /** 0–1 of the whole. */
  share: number
  icon?: ReactNode
}

const R = 52
const STROKE = 13
const C = 2 * Math.PI * R
/** The surface gap between arcs, in px of the circumference. */
const GAP = 2

/** The largest slices, and "Other" for the rest once there are more than six. */
export function fold(slices: Slice[], max = SERIES.length): Slice[] {
  if (slices.length <= max) return slices
  const kept = slices.slice(0, max - 1)
  const rest = slices.slice(max - 1)
  return [
    ...kept,
    {
      key: 'other',
      label: `Other (${rest.length})`,
      valueUsd: rest.reduce((s, x) => s + x.valueUsd, 0),
      share: rest.reduce((s, x) => s + x.share, 0),
    },
  ]
}

/**
 * Allocation ring (ssych ui's Sectors Donut, on Sōba's series colours):
 * slices as arcs around the total, legend rows beside it with each slice's
 * value and share. Hovering or focusing a row or arc dims the rest, so one
 * weight reads at a time; the legend is the label (never colour alone).
 */
export function AllocationDonut({
  slices,
  center,
  caption,
  className,
}: {
  slices: Slice[]
  center: ReactNode
  caption: string
  className?: string
}) {
  const reduced = useReducedMotion()
  const [hot, setHot] = useState<number | null>(null)
  const shown = fold(slices)
  let acc = 0
  const arcs = shown.map((s, i) => {
    const start = acc
    acc += s.share
    return { ...s, start, color: s.key === 'other' ? OTHER_COLOR : SERIES[i]! }
  })
  const focused = hot === null ? null : arcs[hot]

  return (
    <div className={cn('flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8', className)}>
      <div className="relative size-[148px] shrink-0">
        <svg width={148} height={148} viewBox="0 0 132 132" className="-rotate-90" aria-hidden>
          <circle cx={66} cy={66} r={R} fill="none" stroke="var(--soba-control)" strokeWidth={STROKE} />
          {arcs.map((a, i) => (
            <motion.circle
              key={a.key}
              cx={66}
              cy={66}
              r={R}
              fill="none"
              stroke={a.color}
              strokeWidth={STROKE}
              strokeDasharray={`${Math.max(0.5, a.share * C - (arcs.length > 1 ? GAP : 0))} ${C}`}
              strokeDashoffset={-(a.start * C)}
              initial={{ opacity: reduced ? 1 : 0 }}
              animate={{ opacity: hot === null || hot === i ? 1 : 0.22 }}
              transition={reduced ? { duration: 0 } : { duration: 0.35, ease: EASE, delay: 0.06 * i }}
              onMouseEnter={() => setHot(i)}
              onMouseLeave={() => setHot(null)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {focused ? (
            <>
              <span className="num text-md font-semibold text-ink">{Math.round(focused.share * 100)}%</span>
              <span className="max-w-[96px] truncate text-2xs text-muted-ink">{focused.label}</span>
            </>
          ) : (
            <>
              <span className="num text-md font-semibold text-ink">{center}</span>
              <span className="text-2xs text-muted-ink">{caption}</span>
            </>
          )}
        </div>
      </div>

      <ul className="flex w-full min-w-0 flex-col">
        {arcs.map((a, i) => (
          <li key={a.key}>
            <button
              type="button"
              onMouseEnter={() => setHot(i)}
              onMouseLeave={() => setHot(null)}
              onFocus={() => setHot(i)}
              onBlur={() => setHot(null)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left transition-opacity duration-200',
                hot !== null && hot !== i && 'opacity-40',
              )}
            >
              <span aria-hidden className="size-2.5 shrink-0 rounded-xs" style={{ background: a.color }} />
              {a.icon}
              <span className="min-w-0 flex-1 truncate text-sm text-body">{a.label}</span>
              <Money value={a.valueUsd} compact className="text-sm text-muted-ink" />
              <span className="num w-11 text-right text-sm font-medium text-ink">
                {a.share < 0.005 ? '<1%' : `${Math.round(a.share * 100)}%`}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
