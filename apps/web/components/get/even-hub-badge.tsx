import { EvenMark } from '@/components/brand/even-mark'
import { EVEN_HUB } from '@/lib/even-hub'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

/**
 * The store badge, shaped like the App Store's:
 * Even's mark, "Get it on / Even Hub". Its bars light up in lens green and a
 * sheen crosses it. Live, it opens Sōba's Even Hub page; while Even reviews
 * Sōba it says so and leads to the Beta on /get.
 */
export function EvenHubBadge({
  listed,
  size = 'lg',
  className,
}: {
  listed: boolean
  size?: 'lg' | 'sm'
  className?: string
}) {
  const body = (
    <>
      <span aria-hidden className="even-badge-sheen" />
      <EvenMark lit className={size === 'lg' ? 'h-[18px] w-[22px]' : 'h-3.5 w-[17px]'} />
      <span className="flex flex-col items-start leading-none">
        <span
          className={cn(
            'tracking-wide text-white/70 uppercase',
            size === 'lg' ? 'text-[10px]' : 'text-[8.5px]',
          )}
        >
          {listed ? 'Get it on' : 'Soon on'}
        </span>
        <span
          className={cn(
            'font-semibold tracking-[-0.02em]',
            size === 'lg' ? 'mt-1 text-lg' : 'mt-0.5 text-sm',
          )}
        >
          Even Hub
        </span>
      </span>
      {!listed && size === 'lg' && (
        <span className="ml-1 flex items-center gap-1.5 rounded-full bg-white/8 px-2 py-1 text-[11px] font-medium text-white/80">
          <span className="size-1.5 animate-pulse rounded-full bg-amber-300" />
          In review
        </span>
      )}
    </>
  )
  const classes = cn(
    'group relative isolate inline-flex items-center overflow-hidden rounded-[14px] border border-white/15 bg-black text-white shadow-[0_10px_30px_-12px_rgba(0,0,0,0.9)] transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-white/30',
    size === 'lg' ? 'h-14 gap-3 pr-3 pl-4' : 'h-10 gap-2 px-3',
    className,
  )
  const label = listed ? 'Get Sōba on Even Hub' : 'Sōba is in Even Hub review: get the Beta'
  return listed ? (
    <a href={EVEN_HUB.storeUrl} aria-label={label} className={classes}>
      {body}
    </a>
  ) : (
    // A plain link, so the hash change fires on /get itself and the Beta form opens.
    <a href={`${ROUTES.get}#beta`} aria-label={label} className={classes}>
      {body}
    </a>
  )
}
