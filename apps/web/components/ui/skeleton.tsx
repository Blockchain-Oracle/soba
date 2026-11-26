import { cn } from '@/lib/utils'

/** A loading block shaped like what it stands for. Wrap groups in <Loading label>. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('skeleton block rounded-sm', className)} />
}

/** A region that is loading: one spoken label, any number of skeletons inside. */
export function Loading({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}
