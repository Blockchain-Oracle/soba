'use client'

import Link from 'next/link'
import { GlassesStill, type Quad } from '@/components/glasses/glasses-still'
import { buttonClasses } from '@/components/ui/button'
import { ROUTES } from '@/lib/routes'
import { useLiveHome } from './live-screens'

/**
 * The display zones on the closing still (`public/glasses/pair-still`, the
 * Blender turntable's frame 1 at 2×, −16°, cropped to the pair): corners as
 * shares of the image, from the render's own frames.json.
 */
const PAIR_STILL = {
  src: '/glasses/pair-still',
  aspect: 2520 / 1180,
  zones: [
    [
      [0.11597, 0.27268],
      [0.29991, 0.28673],
      [0.30053, 0.4948],
      [0.11754, 0.47689],
    ],
    [
      [0.52681, 0.30406],
      [0.72717, 0.31936],
      [0.72541, 0.53637],
      [0.52618, 0.51687],
    ],
  ] as Quad[],
}

/**
 * The closing stage (Kraken recipe): the promise again, briefly, one clear
 * way in, and the product rising from the bottom edge. The pair is a rendered
 * still with the live lens laid on it (plan R5.7: one WebGL canvas per page,
 * the day's).
 */
export function Closing() {
  const view = useLiveHome()

  return (
    <section aria-labelledby="closing-title" className="stage mt-28 overflow-hidden sm:mt-36">
      <div className="mx-auto flex max-w-[828px] flex-col items-center px-5 pt-20 text-center sm:pt-28">
        <h2 id="closing-title" className="text-display text-on-stage">
          Trade with your eyes up.
        </h2>
        <p className="mt-3 text-[18px] leading-7 text-on-stage-dim sm:text-[22px] sm:leading-8">
          Try it with practice money and virtual glasses first, or connect your own.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
          <Link href={ROUTES.sandbox} className={buttonClasses('primary')}>
            Try it free
          </Link>
          <Link
            href={ROUTES.signIn}
            className="inline-flex h-12 items-center rounded-[12px] bg-white/10 px-4 font-medium text-on-stage transition-colors duration-150 hover:bg-white/16"
          >
            Get started
          </Link>
        </div>
      </div>
      <div className="mx-auto mt-10 max-w-[980px] px-5 [mask-image:linear-gradient(180deg,#000_70%,transparent_100%)]">
        <GlassesStill
          src={PAIR_STILL.src}
          zones={PAIR_STILL.zones}
          aspect={PAIR_STILL.aspect}
          view={view}
          empty="Sōba"
          alt="The Sōba lens on a pair of G2-style glasses: every holding, riskiest first."
        />
      </div>
    </section>
  )
}
