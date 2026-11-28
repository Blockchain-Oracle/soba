import { cn } from '@/lib/utils'

/**
 * Even Realities' mark (the block "E" from their own emails and Even Hub),
 * drawn as its blocks so its three bars can light up like the lens's three
 * lines. `lit` runs the bars in lens green one after another.
 */
export function EvenMark({ className, lit = false }: { className?: string; lit?: boolean }) {
  const bar = (y: number, i: number) => (
    <rect
      key={y}
      x={2}
      y={y}
      width={4}
      height={1}
      className={cn('fill-current', lit && 'even-mark-bar')}
      style={lit ? { animationDelay: `${i * 0.28}s` } : undefined}
    />
  )
  return (
    <svg viewBox="0 0 6 5" aria-hidden className={cn('shrink-0', className)} shapeRendering="crispEdges">
      <rect x={0} y={0} width={1} height={5} className="fill-current" />
      <rect x={1} y={1} width={1} height={1} className="fill-current" />
      <rect x={1} y={3} width={1} height={1} className="fill-current" />
      {[0, 2, 4].map(bar)}
    </svg>
  )
}
