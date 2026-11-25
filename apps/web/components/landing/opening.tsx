'use client'

import Link from 'next/link'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { LensControls } from '@/components/lens/lens-controls'
import { buttonClasses } from '@/components/ui/command-button'
import { ROUTES } from '@/lib/routes'
import { useMediaQuery } from '@/lib/use-media-query'
import { useDemoFeed, useDemoLens } from './demo-feed'

/**
 * The opening (Kraken recipe): an inset stage of lens-green light on black,
 * a centred promise, one main action, and the product as a physical exhibit:
 * the glasses floating below, their lens showing the live demo account.
 */
export function Opening() {
  const { view, rotation, labels } = useDemoLens()
  const { live } = useDemoFeed()
  // Phones look straight into one lens so the text stays readable; wider screens show the pair.
  const phone = useMediaQuery('(max-width: 640px)')

  return (
    <section aria-labelledby="promise" className="px-2.5 pt-2.5 sm:px-5 sm:pt-5">
      <div className="stage mx-auto max-w-[1400px] overflow-hidden rounded-[24px] sm:rounded-[32px]">
        <div className="mx-auto flex max-w-[860px] flex-col items-center px-5 pt-14 text-center sm:pt-20">
          <p className="text-[18px] leading-7 text-lens sm:text-[24px] sm:leading-8">For Even Realities G2</p>
          <h1 id="promise" className="text-display mt-4 text-on-stage sm:mt-6">
            Your trading session at a glance, on your glasses.
          </h1>
          <p className="mt-3 max-w-[680px] text-[18px] leading-7 text-on-stage-dim sm:text-[22px] sm:leading-8">
            Hyperliquid, Polymarket and your exchanges on Even G2. See what matters, tap to act, with a
            read-back first.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
            <Link href={ROUTES.demo} className={buttonClasses('primary')}>
              Try the live demo
            </Link>
            <Link
              href={ROUTES.signIn}
              className="inline-flex h-12 items-center rounded-[12px] bg-white/10 px-4 font-medium text-on-stage transition-colors duration-150 hover:bg-white/16"
            >
              Get started
            </Link>
          </div>
        </div>

        <GlassesDisplay
          view={view}
          empty={['Sōba', 'Loading the live demo…']}
          pose={phone ? 'lens' : 'pair'}
          waitForInteraction
          className="mx-auto mt-6 w-full max-w-[1100px] sm:mt-10"
          stageClassName="aspect-[4/3] sm:aspect-[2/1] [mask-image:radial-gradient(closest-side,#000_62%,transparent_100%)]"
        />
        <LensControls rotation={rotation} labels={labels} className="mt-1" />
        <p className="flex items-center justify-center gap-2 px-5 pb-8 text-center text-[13px] text-on-stage-dim sm:pb-10">
          <span
            aria-hidden
            className={
              live ? 'size-1.5 animate-pulse rounded-full bg-lens' : 'size-1.5 rounded-full bg-white/30'
            }
          />
          {live
            ? 'Live: public Hyperliquid and Polymarket accounts, read-only'
            : 'Public Hyperliquid and Polymarket accounts, read-only'}
        </p>
      </div>
    </section>
  )
}
