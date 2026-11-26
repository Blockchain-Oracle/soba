'use client'

import type { GlassView } from '@soba/core'
import {
  AnimatePresence,
  motion,
  useInView,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from 'motion/react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import Link from 'next/link'
import { type RefObject, useRef, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { buttonClasses } from '@/components/ui/button'
import { ROUTES } from '@/lib/routes'
import { useAfterIdle } from '@/lib/use-after-idle'
import { useMediaQuery, usePrefersReducedMotion } from '@/lib/use-media-query'
import { useWebGL } from '@/lib/use-webgl'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'
import { useDayGlances } from './day-glances'
import { dotMatrix } from './fonts'
import { LogoBeam } from './logo-beam'
import { Plates } from './plates'
import { DAY, PLATES, STEP_VH } from './scenes'

const DayCanvas = dynamic(() => import('./day-canvas'), { ssr: false })

const N = DAY.length
/** Daylight under this is after dusk: the lens blooms. */
const NIGHT_BELOW = 0.32
const VENUE_NAME: Record<string, string> = {
  hyperliquid: 'Hyperliquid',
  polymarket: 'Polymarket',
  trust: 'Trust Wallet',
  gram: 'Gram Wallet',
  binance: 'Binance',
  bybit: 'Bybit',
  okx: 'OKX',
  coinbase: 'Coinbase',
}

/** The words on the lens, for screen readers and anyone reading without the 3D. */
function spoken(view: GlassView | null) {
  if (!view) return ''
  return [view.headerLeft, view.headerRight, ...view.body.map((l) => l.text), view.hint]
    .filter(Boolean)
    .join('. ')
}

function Opening() {
  return (
    <div className="max-w-[640px]">
      <p className="text-md text-accent-ink">For Even Realities G2</p>
      <h1 id="promise" className="text-display mt-3 text-on-stage">
        Your trading day, at a glance.
      </h1>
      <p className="mt-3 max-w-[540px] text-lg text-on-stage-dim">
        Hyperliquid, Polymarket, your exchanges and wallets on your glasses. Glance, tap, done, with a
        read-back first.
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-2.5">
        <Link href={ROUTES.sandbox} className={buttonClasses('primary')}>
          Try it free
        </Link>
        <Link href={ROUTES.signIn} className={buttonClasses('on-stage')}>
          Get started
        </Link>
      </div>
    </div>
  )
}

/** The time and this step's one line, bottom left. */
function Caption({ step }: { step: number }) {
  const s = DAY[step]!
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={step}
        initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        exit={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <p
          className={cn(
            dotMatrix.className,
            'text-[44px] leading-none tracking-wide text-accent-ink sm:text-[64px]',
          )}
        >
          {s.time}
        </p>
        {step > 0 && <p className="text-heading mt-3 max-w-[560px] text-on-stage">{s.line}</p>}
      </motion.div>
    </AnimatePresence>
  )
}

/** The venues whose data this step shows, arriving from the edge. */
function Arrivals({ step, chips }: { step: number; chips: RefObject<HTMLDivElement | null>[] }) {
  const logos = DAY[step]!.logos
  return (
    <div className="pointer-events-none flex flex-col items-end gap-2">
      <AnimatePresence initial={false}>
        {logos.map((venue, i) => (
          <motion.div
            key={`${step}-${venue}`}
            ref={chips[i]}
            initial={{ opacity: 0, x: 28 }}
            animate={{
              opacity: 1,
              x: 0,
              transition: { delay: 0.25 + i * 0.12, duration: 0.5, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{ opacity: 0, x: 16, transition: { duration: 0.2 } }}
            className="flex items-center gap-2.5 rounded-full bg-[rgb(3_5_4/0.55)] py-1.5 pr-3.5 pl-1.5 ring-1 ring-white/10 backdrop-blur-md"
          >
            <Image
              src={VENUE_LOGOS[venue]}
              alt=""
              width={28}
              height={28}
              className="size-7 rounded-full object-cover"
            />
            <span className="text-sm text-on-stage">{VENUE_NAME[venue]}</span>
            <span className="h-px w-8 bg-gradient-to-r from-accent-ink to-transparent" aria-hidden />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

/** Reduced motion or no WebGL: the same day as a calm stack of stills. */
function StillDay({ views }: { views: (GlassView | null)[] }) {
  return (
    <section aria-labelledby="promise" className="stage">
      <div className="mx-auto max-w-[1200px] px-5 pt-16 pb-10 sm:px-8 sm:pt-24">
        <Opening />
      </div>
      <ol className="mx-auto grid max-w-[1200px] gap-4 px-5 pb-20 sm:px-8">
        {DAY.map((s, i) => (
          <li key={s.time} className="relative overflow-hidden rounded-xl ring-1 ring-white/10">
            <picture>
              <source media="(orientation: portrait)" srcSet={`/scenes/${s.plate}-tall-soft.avif`} />
              <img
                src={`/scenes/${s.plate}-wide-soft.avif`}
                alt={PLATES[s.plate].alt}
                className="absolute inset-0 size-full object-cover opacity-60"
                loading="lazy"
              />
            </picture>
            <div className="relative grid gap-4 p-5 sm:grid-cols-[1fr_minmax(0,420px)] sm:items-end sm:p-8">
              <div>
                <p className={cn(dotMatrix.className, 'text-[40px] leading-none text-accent-ink')}>
                  {s.time}
                </p>
                <p className="text-heading mt-2 text-on-stage">{s.line}</p>
              </div>
              <Lens view={views[i] ?? null} empty={['Loading the live demo…']} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

/**
 * "A day of glances" (plan §R5.7): the landing's story. The glasses stay on
 * screen; the world behind them moves from dawn to dinner as you scroll, and
 * each step is one glance at a real Sōba screen. Native scroll drives it (a
 * tall track with a sticky stage): no wheel hijacking.
 */
export function DayStory() {
  const track = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const lensTarget = useRef<HTMLSpanElement>(null)
  // A step brings at most two venues; each chip's beam runs from it into the lens.
  const chipA = useRef<HTMLDivElement>(null)
  const chipB = useRef<HTMLDivElement>(null)
  const chips = [chipA, chipB]
  const views = useDayGlances()
  const reduced = usePrefersReducedMotion()
  const webgl = useWebGL()
  const idle = useAfterIdle()
  const phone = useMediaQuery('(max-width: 767px)')
  const onScreen = useInView(track)
  const [step, setStep] = useState(0)
  const [ready, setReady] = useState(false)

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] })
  useMotionValueEvent(scrollYProgress, 'change', (p) => {
    const next = Math.min(N - 1, Math.max(0, Math.floor(p * N)))
    setStep((s) => (s === next ? s : next))
  })
  // Put them on during the first step, take them off going into the last.
  const worn = useTransform(
    scrollYProgress,
    [0.35 / N, 1.05 / N, (N - 1.1) / N, (N - 0.45) / N],
    [0, 1, 1, 0],
    {
      clamp: true,
    },
  )
  const centres = DAY.map((_, i) => (i + 0.5) / N)
  const daylight = useTransform(
    scrollYProgress,
    centres,
    DAY.map((s) => s.daylight),
    { clamp: true },
  )
  const promiseOut = useTransform(scrollYProgress, [0, 0.4 / N], [1, 0], { clamp: true })

  if (reduced || webgl === false) return <StillDay views={views} />

  return (
    <section
      ref={track}
      aria-labelledby="promise"
      className="relative"
      style={{ height: `${N * STEP_VH + STEP_VH * 0.6}vh` }}
    >
      <div ref={stage} className="sticky top-0 h-dvh overflow-hidden">
        <Plates progress={scrollYProgress} daylight={daylight} />

        {/* The live pair fades in once its first frame is ready; until then the scene and the copy carry the page. */}
        <div
          className={cn(
            'absolute inset-0 transition-opacity duration-700',
            ready ? 'opacity-100' : 'opacity-0',
          )}
        >
          {idle && webgl && (
            <DayCanvas
              view={views[step] ?? null}
              // After dusk the lens's light blooms (the day's arc: faint by day, bright at night).
              night={DAY[step]!.daylight < NIGHT_BELOW}
              worn={worn}
              daylight={daylight}
              active={onScreen}
              phone={phone}
              onReady={() => setReady(true)}
            />
          )}
        </div>

        <div className="relative mx-auto flex h-full max-w-[1400px] flex-col justify-between px-5 pt-24 pb-10 sm:px-8 sm:pt-28 sm:pb-14">
          <motion.div style={{ opacity: promiseOut }} className={cn(step > 0 && 'pointer-events-none')}>
            <Opening />
          </motion.div>
          <div className="flex items-end justify-between gap-6">
            {/* The first step's words are the promise above; its clock joins once the day starts. */}
            {step > 0 ? <Caption step={step} /> : <span />}
            <Arrivals step={step} chips={chips} />
          </div>
        </div>

        {/* Where the worn lens sits on screen: the beams end here. */}
        <span
          ref={lensTarget}
          aria-hidden
          className="pointer-events-none absolute top-[50%] left-[80%] size-1 max-md:top-[52%] max-md:left-[55%]"
        />
        {ready &&
          DAY[step]!.logos.map((venue, i) => (
            <LogoBeam
              key={`${step}-${venue}`}
              container={stage}
              from={chips[i]!}
              to={lensTarget}
              delay={0.25 + i * 0.12}
            />
          ))}

        <p className="sr-only" aria-live="polite">
          {DAY[step]!.time}. {DAY[step]!.line} On the glasses: {spoken(views[step] ?? null)}
        </p>
      </div>
    </section>
  )
}
