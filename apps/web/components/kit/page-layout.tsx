import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Every page's frame: content, and an optional right rail that drops under the
 * content on narrow screens. Mobile first; checked at 390, 1024 and 1440.
 */
export function PageLayout({
  children,
  rail,
  className,
}: {
  children: ReactNode
  rail?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'mx-auto grid w-full max-w-6xl gap-6',
        rail ? 'lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]' : null,
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
      {rail ? <aside className="flex min-w-0 flex-col gap-6">{rail}</aside> : null}
    </div>
  )
}

/** A section's heading row: the title, and an optional action on the right. */
export function SectionHeader({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {action}
    </div>
  )
}
