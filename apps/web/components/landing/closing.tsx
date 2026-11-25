'use client'

import { useInView } from 'motion/react'
import Link from 'next/link'
import { useRef } from 'react'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { LensControls } from '@/components/lens/lens-controls'
import { buttonClasses } from '@/components/ui/command-button'
import { ROUTES } from '@/lib/routes'
import { useDemoLens } from './demo-feed'

/**
 * The closing stage (Kraken recipe): the promise again, briefly, one clear
 * way in, and the product rising from the bottom edge. The 3D glasses load
 * only as the section approaches.
 */
export function Closing() {
  const { view, rotation, labels } = useDemoLens()
  const section = useRef<HTMLElement>(null)
  const near = useInView(section, { once: true, margin: '400px 0px' })

  return (
    <section ref={section} aria-labelledby="closing-title" className="stage mt-28 overflow-hidden sm:mt-36">
      <div className="mx-auto flex max-w-[828px] flex-col items-center px-5 pt-20 text-center sm:pt-28">
        <h2 id="closing-title" className="text-display text-on-stage">
          Trade with your eyes up.
        </h2>
        <p className="mt-3 text-[18px] leading-7 text-on-stage-dim sm:text-[22px] sm:leading-8">
          Try it on real public accounts first, or connect your own.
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
      <LensControls rotation={rotation} labels={labels} className="mt-6" />
      <div className="mx-auto mt-4 h-[240px] max-w-[980px] overflow-hidden sm:h-[380px]">
        {near ? (
          <GlassesDisplay
            view={view}
            empty={['Sōba']}
            pose="pair"
            waitForInteraction
            className="w-full"
            stageClassName="aspect-[2/1] [mask-image:radial-gradient(closest-side,#000_62%,transparent_100%)]"
          />
        ) : null}
      </div>
    </section>
  )
}
