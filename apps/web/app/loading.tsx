import { MARK } from '@soba/brand'
import { MarkStrokes } from '@/components/brand/logo'

/**
 * Shown while a page's data loads: Sōba's mark writing itself, the strokes of
 * 相 drawn in one after another. Pages draw their own skeletons when they can.
 */
export default function Loading() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center bg-canvas">
      <span className="sr-only">Loading…</span>
      <svg viewBox="0 0 64 64" aria-hidden className="logo-boot size-16">
        <rect width="64" height="64" rx={MARK.radius} fill={MARK.plate} />
        <MarkStrokes pathClassName="stroke" />
      </svg>
    </div>
  )
}
