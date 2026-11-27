/**
 * Sōba's mark, as the app draws it (apps/web/components/brand/logo.tsx): a tiny lit lens, 2:1 like the G2
 * display, with three lines of green light on black glass.
 */
export function SobaMark({ width = 32, className = '' }: { width?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 16" width={width} height={width / 2} aria-hidden className={className}>
      <rect x="0" y="0" width="32" height="16" rx="4" fill="var(--lens-ground)" />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="15"
        rx="3.5"
        fill="none"
        stroke="var(--lens)"
        strokeOpacity="0.22"
      />
      <rect x="5" y="4" width="15" height="1.8" rx="0.9" fill="var(--lens)" />
      <rect x="5" y="7.2" width="10" height="1.8" rx="0.9" fill="var(--lens)" fillOpacity="0.7" />
      <rect x="5" y="10.4" width="6" height="1.8" rx="0.9" fill="var(--lens)" fillOpacity="0.4" />
    </svg>
  )
}
