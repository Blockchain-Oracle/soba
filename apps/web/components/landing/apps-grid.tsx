import { supportsNetwork, VENUE_ORDER, VENUES } from '@soba/core'
import Image from 'next/image'
import { cn } from '@/lib/utils'
import { CONNECTABLE, VENUE_LOGOS } from '@/lib/venues'

/**
 * Every app Sōba connects, from the same table the server uses: what works in
 * Live, what has a Practice account, and what is still coming.
 */
export function AppsGrid() {
  return (
    <section
      id="apps"
      aria-labelledby="apps-title"
      className="mx-auto max-w-[1284px] scroll-mt-24 px-4 pt-24 sm:pt-28"
    >
      <div className="mx-auto max-w-[828px] text-center">
        <h2 id="apps-title" className="text-heading text-ink">
          The apps you already trade on
        </h2>
        <p className="text-support mt-3 text-muted-ink">
          Crypto futures, prediction markets, exchanges and wallets, side by side.
        </p>
      </div>
      <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {VENUE_ORDER.map((id) => {
          const venue = VENUES[id]
          const ready = CONNECTABLE.includes(id)
          return (
            <li key={id} className="panel flex items-center gap-4 p-4">
              <Image
                src={VENUE_LOGOS[id]}
                alt=""
                className={cn('size-11 shrink-0 rounded-[12px]', !ready && 'opacity-60 grayscale')}
                width={44}
                height={44}
              />
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-semibold text-ink">{venue.name}</p>
                <p className="truncate text-[14px] text-muted-ink">{venue.blurb}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {ready ? (
                  <>
                    <Chip tone="live">Live</Chip>
                    {venue.test.available && supportsNetwork(id, 'test') ? <Chip>Practice</Chip> : null}
                  </>
                ) : (
                  <Chip tone="soon">Coming</Chip>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: 'live' | 'soon' }) {
  return (
    <span
      className={cn(
        'rounded-[8px] px-2 py-0.5 text-[12px] font-medium',
        tone === 'live'
          ? 'bg-accent-soft text-accent-ink'
          : tone === 'soon'
            ? 'bg-control text-muted-ink'
            : 'bg-control text-muted-ink',
      )}
    >
      {children}
    </span>
  )
}
