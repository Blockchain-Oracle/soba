import { LogoMark } from '@/components/brand/logo'

/** Shown while a page's data loads: the mark, breathing. Pages draw their own skeletons when they can. */
export default function Loading() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center bg-canvas">
      <span className="sr-only">Loading…</span>
      <LogoMark className="h-6 w-12 animate-pulse" />
    </div>
  )
}
