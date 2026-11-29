import { MARK } from '@soba/brand'
import Link from 'next/link'
import { cn } from '@/lib/utils'

/** The 相 strokes on the 64 grid; `className` on a path lets the loader draw them in turn. */
export function MarkStrokes({ pathClassName }: { pathClassName?: string }) {
  return (
    <g fill="none" stroke={MARK.ink} strokeWidth={MARK.stroke} strokeLinecap="round" strokeLinejoin="round">
      {MARK.strokes.map((d) => (
        <path key={d} d={d} className={pathClassName} pathLength={1} />
      ))}
    </g>
  )
}

/**
 * Sōba's mark: 相 (from 相場, the market price) in deep ink on a pale mint
 * tile, the same in both themes. A faint inner edge keeps the tile visible on
 * the light theme's white header.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn('size-7 shrink-0', className)}>
      <rect width="64" height="64" rx={MARK.radius} fill={MARK.plate} />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx={MARK.radius - 1}
        fill="none"
        stroke={MARK.ink}
        strokeOpacity="0.12"
        strokeWidth="2"
      />
      <MarkStrokes />
    </svg>
  )
}

export function Logo({ href = '/', className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn('flex items-center gap-2.5 text-lg font-semibold tracking-[-0.03em] text-ink', className)}
    >
      <LogoMark />
      Sōba
    </Link>
  )
}
