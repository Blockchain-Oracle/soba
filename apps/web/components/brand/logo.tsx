import Link from 'next/link'
import { cn } from '@/lib/utils'

/** Sōba's mark: a tiny lens (2:1, like the G2 display) with three lines of green light. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 16" aria-hidden className={cn('h-4 w-8', className)}>
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="15"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.35"
      />
      <rect x="4" y="4" width="16" height="1.6" rx="0.8" fill="var(--soba-lens)" />
      <rect x="4" y="7.2" width="11" height="1.6" rx="0.8" fill="var(--soba-lens)" fillOpacity="0.75" />
      <rect x="4" y="10.4" width="7" height="1.6" rx="0.8" fill="var(--soba-lens)" fillOpacity="0.4" />
    </svg>
  )
}

export function Logo({ href = '/', className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn('flex items-center gap-2.5 text-[17px] tracking-[-0.03em] text-headline', className)}
    >
      <LogoMark className="text-headline" />
      Sōba
    </Link>
  )
}
