import Link from 'next/link'
import { cn } from '@/lib/utils'

/**
 * Sōba's mark: a tiny lit lens (2:1, like the G2 display): three lines of green
 * light on black glass. It reads the same on light and dark backgrounds.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 16" aria-hidden className={cn('h-4 w-8', className)}>
      <rect x="0" y="0" width="32" height="16" rx="4" fill="var(--soba-lens-ground)" />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="15"
        rx="3.5"
        fill="none"
        stroke="var(--soba-lens)"
        strokeOpacity="0.22"
      />
      <rect x="5" y="4" width="15" height="1.8" rx="0.9" fill="var(--soba-lens)" />
      <rect x="5" y="7.2" width="10" height="1.8" rx="0.9" fill="var(--soba-lens)" fillOpacity="0.7" />
      <rect x="5" y="10.4" width="6" height="1.8" rx="0.9" fill="var(--soba-lens)" fillOpacity="0.4" />
    </svg>
  )
}

export function Logo({ href = '/', className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'flex items-center gap-2.5 text-[18px] font-semibold tracking-[-0.03em] text-headline',
        className,
      )}
    >
      <LogoMark />
      Sōba
    </Link>
  )
}
