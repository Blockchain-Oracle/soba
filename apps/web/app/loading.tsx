/**
 * Shown while a page's data loads: Sōba's mark waking up, its three lines of
 * light drawing in one after another like the G2's display. Pages draw their
 * own skeletons when they can.
 */
export default function Loading() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center bg-lens-ground">
      <span className="sr-only">Loading…</span>
      <svg viewBox="0 0 32 16" aria-hidden className="logo-boot h-8 w-16">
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
        <rect className="bar" x="5" y="4" width="15" height="1.8" rx="0.9" fill="var(--soba-lens)" />
        <rect
          className="bar"
          x="5"
          y="7.2"
          width="10"
          height="1.8"
          rx="0.9"
          fill="var(--soba-lens)"
          fillOpacity="0.7"
        />
        <rect
          className="bar"
          x="5"
          y="10.4"
          width="6"
          height="1.8"
          rx="0.9"
          fill="var(--soba-lens)"
          fillOpacity="0.4"
        />
      </svg>
    </div>
  )
}
