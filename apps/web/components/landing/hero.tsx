'use client'

import { motion, useInView, useScroll, useTransform } from 'motion/react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { type CSSProperties, useRef } from 'react'
import { useDemoSession } from '@/components/lens/demo-session'
import { Lens } from '@/components/lens/lens'
import { pillClasses } from '@/components/ui/command-button'
import { LogoMarquee } from '@/components/ui/logo-cloud-3'
import { LuminousTopography } from '@/components/ui/luminous-topography'
import { useAfterIdle } from '@/lib/use-after-idle'
import { usePrefersReducedMotion } from '@/lib/use-media-query'
import { useWebGL } from '@/lib/use-webgl'
import { cn } from '@/lib/utils'

const GlassesScene = dynamic(() => import('@/components/landing/glasses-scene'), { ssr: false })

const GESTURES = [
  { key: 'glance', label: 'Glance' },
  { key: 'swipe', label: 'Swipe' },
  { key: 'tap', label: 'Tap' },
  { key: 'confirm', label: 'Confirm' },
  { key: 'done', label: 'Receipt' },
] as const

const VENUE_STRIP = [
  { name: 'Hyperliquid', src: '/logos/hyperliquid.png' },
  { name: 'Binance', src: '/logos/binance.svg' },
  { name: 'Bybit', src: '/logos/bybit.jpg' },
  { name: 'OKX', src: '/logos/okx.png' },
  { name: 'Coinbase', src: '/logos/coinbase.svg' },
  { name: 'Polymarket', src: '/logos/polymarket.png' },
  { name: 'Gram Wallet', src: '/logos/gram.png' },
  { name: 'Trust Wallet', src: '/logos/trust.svg' },
  { name: 'Interactive Brokers', src: '/logos/ibkr.png' },
  { name: 'Telegram', src: '/logos/telegram.svg' },
]

function gestureGroup(g: string): string {
  if (g === 'scroll') return 'tap'
  if (g === 'sending') return 'confirm'
  return g
}

/**
 * The opening: a pair of glasses built in 3D with your session glowing on the
 * lens. Scrolling turns them to face you, then flies into the lens until the
 * display fills the screen, which is where the next chapter begins.
 */
export function Hero() {
  const demo = useDemoSession()
  const active = gestureGroup(demo.gesture)
  const track = useRef<HTMLElement>(null)
  const reduced = usePrefersReducedMotion()
  const webgl = useWebGL()
  // Assume WebGL until proven otherwise, so the first layout is the final one
  // (no jump when the check finishes); the 3D itself mounts once the page is idle.
  const cinematic = webgl !== false && !reduced
  const idle = useAfterIdle()
  const onScreen = useInView(track, { margin: '0px 0px 0px 0px' })

  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] })
  const promiseOpacity = useTransform(scrollYProgress, [0, 0.28], [1, 0])
  const promiseY = useTransform(scrollYProgress, [0, 0.28], [0, -80])
  const fieldOpacity = useTransform(scrollYProgress, [0, 0.5], [1, 0])
  const legendOpacity = useTransform(scrollYProgress, [0.05, 0.3], [1, 0])
  const outroOpacity = useTransform(scrollYProgress, [0.78, 0.95], [0, 1])
  const outroY = useTransform(scrollYProgress, [0.78, 0.95], [24, 0])

  return (
    <>
      <section
        ref={track}
        className={cn('relative', cinematic && 'force-dark h-[270vh] bg-canvas text-body')}
        aria-label="Sōba"
      >
        <div className={cn('overflow-hidden', cinematic ? 'sticky top-0 h-[100dvh]' : 'relative')}>
          {!cinematic && (
            <motion.div aria-hidden className="absolute inset-0" style={{ opacity: fieldOpacity }}>
              <LuminousTopography
                className="absolute inset-0"
                accent="var(--soba-command)"
                intensity={0.75}
                density={0.85}
                safeArea={{ x: 0, y: 0.35, w: 0.5, h: 0.65 }}
                focalPoint={[{ x: 0.72, y: 0.45 }]}
                seed={7}
                style={{ '--motiq-fg': 'var(--soba-phosphor)', '--motiq-bg': 'transparent' } as CSSProperties}
              />
            </motion.div>
          )}

          {cinematic && webgl && idle && (
            <div className="absolute inset-0 animate-in fade-in duration-1000">
              <GlassesScene view={demo.view} progress={scrollYProgress} active={onScreen} />
            </div>
          )}

          <div
            className={cn(
              'relative mx-auto flex max-w-[1856px] flex-col px-5 md:px-8',
              cinematic ? 'h-full justify-end pb-[12vh] md:pb-[14vh]' : 'gap-12 pt-20 pb-16',
            )}
          >
            <motion.div
              className="flex max-w-[620px] flex-col gap-6 sm:gap-8"
              style={cinematic ? { opacity: promiseOpacity, y: promiseY } : undefined}
            >
              <p className="eyebrow">For Even Realities G2 glasses</p>
              <h1 className="display text-[34px] sm:text-[60px]">
                Your whole trading session, one line on your lens.{' '}
                <span className="dim">Act on it with a tap.</span>
              </h1>
              <div className="flex flex-wrap gap-3">
                <Link href="/link" className={pillClasses('primary')}>
                  Link your glasses
                </Link>
                <a href="#how" className={pillClasses('secondary')}>
                  See how it works
                </a>
              </div>
            </motion.div>
            {!cinematic && <Lens view={demo.view} className="max-w-[720px]" />}
          </div>

          {cinematic && (
            <>
              <motion.div
                className="absolute right-5 bottom-[12vh] hidden w-[340px] flex-col gap-3 md:right-8 md:flex md:bottom-[14vh]"
                style={{ opacity: legendOpacity }}
              >
                <ol className="grid grid-cols-5 gap-1" aria-label="Gestures">
                  {GESTURES.map((g) => (
                    <li
                      key={g.key}
                      className={cn(
                        'border-t pt-2 font-mono text-[10px] uppercase transition-colors duration-300',
                        active === g.key ? 'border-command text-headline' : 'border-edge text-dim',
                      )}
                    >
                      {g.label}
                    </li>
                  ))}
                </ol>
                <p aria-live="polite" className="text-[14px] text-caption">
                  {demo.caption}
                </p>
              </motion.div>
              <motion.div
                className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 bg-gradient-to-t from-canvas via-canvas/90 to-transparent px-5 pt-32 pb-[9vh] text-center"
                style={{ opacity: outroOpacity, y: outroY }}
              >
                <p className="eyebrow text-phosphor">Inside the lens</p>
                <p className="display text-[32px] sm:text-[44px]">
                  This is what you see. <span className="dim">Nobody else can.</span>
                </p>
              </motion.div>
              <motion.p
                aria-hidden
                className="eyebrow absolute top-24 left-1/2 -translate-x-1/2 md:top-28"
                style={{ opacity: legendOpacity }}
              >
                Scroll to put them on
              </motion.p>
            </>
          )}
        </div>
      </section>

      <div className="border-y border-edge">
        <div className="mx-auto max-w-[1856px] px-5 py-8 md:px-8">
          <LogoMarquee logos={VENUE_STRIP} label="Connects to" />
        </div>
      </div>
    </>
  )
}
