'use client'

import type { GlassView } from '@soba/core'
import {
  AnimatePresence,
  type MotionValue,
  motion,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from 'motion/react'
import { type ReactNode, useRef, useState } from 'react'
import { demoFrames } from '@/components/lens/demo-session'
import { Lens } from '@/components/lens/lens'
import { usePrefersReducedMotion } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'

/**
 * Glance and Act, told the way the glasses work: a deck of cards stacked on top
 * of each other. Scrolling is the gesture: the session card swipes away, the
 * riskiest position rises, a tap slides actions up over it, the ring picks a
 * preset, the card flips to the read-back, and the venue's receipt lands on top.
 */

const BEATS = [
  {
    chapter: '01',
    label: 'Glance',
    title: 'One line, the one thing.',
    dim: 'Total PnL, open positions and the closest liquidation.',
    gesture: 'look',
    hint: 'Just look',
  },
  {
    chapter: '01',
    label: 'Swipe',
    title: 'Swipe to the riskiest.',
    dim: 'Positions are sorted by how close they are to liquidation.',
    gesture: 'swipe',
    hint: 'Swipe the temple',
  },
  {
    chapter: '02',
    label: 'Tap',
    title: 'Tap for actions.',
    dim: 'Presets only, so there is nothing to type on a lens.',
    gesture: 'tap',
    hint: 'Tap',
  },
  {
    chapter: '02',
    label: 'Pick',
    title: 'Scroll the ring to pick.',
    dim: 'Close a quarter, half or all. Set or clear a stop. Move margin.',
    gesture: 'ring',
    hint: 'Scroll the ring',
  },
  {
    chapter: '02',
    label: 'Read back',
    title: 'Read back, then confirm.',
    dim: 'The exact size and price, before anything leaves.',
    gesture: 'tap',
    hint: 'Tap to confirm',
  },
  {
    chapter: '02',
    label: 'Receipt',
    title: 'The venue answers.',
    dim: 'Its own receipt lands on your lens, and in your activity.',
    gesture: 'done',
    hint: 'Done',
  },
] as const

/** Where each beat starts on the 0–1 scroll track. */
const EDGES = [0, 0.15, 0.32, 0.46, 0.6, 0.76, 1] as const

function beatOf(p: number): number {
  for (let i = EDGES.length - 2; i >= 0; i--) if (p >= EDGES[i]!) return i
  return 0
}

function Card({
  view,
  className,
  style,
}: {
  view: GlassView
  className?: string
  style?: Record<string, unknown>
}) {
  return (
    <motion.div
      className={cn(
        'absolute inset-0 overflow-hidden rounded-[14px] border border-[rgba(125,255,180,0.28)] shadow-[0_-12px_40px_-12px_rgba(0,0,0,0.95),0_30px_80px_-20px_rgba(0,0,0,0.9)]',
        className,
      )}
      style={style}
    >
      <Lens view={view} bare />
    </motion.div>
  )
}

/** The temple touchpad, drawn simply, showing the gesture for the current beat. */
function GesturePad({ gesture, hint }: { gesture: string; hint: string }) {
  return (
    <div className="flex items-center gap-5">
      <div className="relative h-10 w-44 overflow-hidden rounded-full border border-edge bg-panel">
        <div className="absolute inset-y-[45%] left-4 right-4 rounded-full bg-edge" />
        <AnimatePresence mode="wait">
          <motion.span
            key={gesture}
            className="absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-command shadow-[0_0_16px_var(--soba-command)]"
            initial={{ opacity: 0 }}
            animate={
              gesture === 'swipe'
                ? { opacity: [0, 1, 1, 0], x: [-60, -20, 50, 60] }
                : gesture === 'tap'
                  ? { opacity: [0, 1, 1, 0], scale: [0.6, 1, 1.6, 1.8] }
                  : gesture === 'ring'
                    ? { opacity: 1, x: [-40, 40, -40] }
                    : gesture === 'done'
                      ? { opacity: 1, scale: 1 }
                      : { opacity: [0.3, 0.8, 0.3] }
            }
            transition={{
              duration: gesture === 'ring' ? 2.4 : 1.4,
              repeat: Number.POSITIVE_INFINITY,
              ease: 'easeInOut',
            }}
          />
        </AnimatePresence>
      </div>
      <p className="eyebrow text-headline">{hint}</p>
    </div>
  )
}

function StepBar({ progress, from, to }: { progress: MotionValue<number>; from: number; to: number }) {
  const fill = useTransform(progress, [from, to], [0, 1], { clamp: true })
  return (
    <div className="h-px w-full bg-edge">
      <motion.div className="h-px origin-left bg-command" style={{ scaleX: fill }} />
    </div>
  )
}

export function DeckStory() {
  const reduced = usePrefersReducedMotion()
  const [f] = useState(demoFrames)
  const track = useRef<HTMLElement>(null)
  const { scrollYProgress: p } = useScroll({ target: track, offset: ['start start', 'end end'] })
  const [beat, setBeat] = useState(0)
  useMotionValueEvent(p, 'change', (v) => setBeat(beatOf(v)))

  // Session card swipes off the top.
  const sessionX = useTransform(p, [0.17, 0.3], ['0%', '125%'])
  const sessionRotate = useTransform(p, [0.17, 0.3], [0, 12])
  const sessionOpacity = useTransform(p, [0.24, 0.3], [1, 0])
  // The deck behind moves up a place.
  // Depth is shown by dimming, never by transparency: stacked cards are solid.
  // Offsets are a share of the card's own height, so the stack keeps its
  // shape on a phone instead of climbing over the text above it.
  const posY = useTransform(p, [0.17, 0.3], ['-10.5%', '0%'])
  const posScale = useTransform(p, [0.17, 0.3], [0.93, 1])
  const posFilter = useTransform(p, [0.17, 0.3], ['brightness(0.8)', 'brightness(1)'])
  const alertY = useTransform(p, [0.17, 0.3], ['-21%', '-10.5%'])
  const alertScale = useTransform(p, [0.17, 0.3], [0.86, 0.93])
  const alertFilter = useTransform(p, [0.17, 0.3], ['brightness(0.6)', 'brightness(0.8)'])
  const watchY = useTransform(p, [0.17, 0.3], ['-31%', '-21%'])
  const watchScale = useTransform(p, [0.17, 0.3], [0.79, 0.86])
  const watchFilter = useTransform(p, [0.17, 0.3], ['brightness(0.42)', 'brightness(0.6)'])
  // Actions slide up over the position; flip into the read-back; lift away when sent.
  const overlayY = useTransform(p, [0.32, 0.4, 0.78, 0.84], ['70%', '0%', '0%', '-30%'])
  const overlayOpacity = useTransform(p, [0.32, 0.38, 0.8, 0.84], [0, 1, 1, 0])
  const overlayFlip = useTransform(p, [0.58, 0.61, 0.64], [1, 0, 1])
  // The receipt lands on top.
  const receiptY = useTransform(p, [0.8, 0.88], ['-45%', '0%'])
  const receiptScale = useTransform(p, [0.8, 0.88], [1.06, 1])
  const receiptOpacity = useTransform(p, [0.8, 0.86], [0, 1])
  const receiptGlow = useTransform(p, [0.86, 0.92, 1], [0, 1, 0.4])

  const overlayView = beat >= 5 ? f.sending : beat === 4 ? f.confirm : beat === 3 ? f.actions : actionsAt0(f)
  const current = BEATS[beat]!

  if (reduced) return <StaticDeck frames={f} />

  return (
    <section
      ref={track}
      id="how"
      className="relative h-[620vh] scroll-mt-16 border-b border-edge"
      aria-label="How it works"
    >
      <div className="sticky top-0 flex h-[100dvh] items-center overflow-hidden">
        <div className="mx-auto grid w-full max-w-[1856px] items-center gap-10 px-5 md:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20">
          <div className="flex flex-col gap-8 lg:gap-12">
            <div className="flex items-end gap-4">
              <AnimatePresence mode="wait">
                <motion.p
                  key={current.chapter}
                  className="chapter-number"
                  aria-hidden
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                >
                  {current.chapter}
                </motion.p>
              </AnimatePresence>
              <p className="eyebrow pb-3">{current.chapter === '01' ? 'Glance' : 'Act'}</p>
            </div>
            <div className="min-h-[150px] sm:min-h-[180px]">
              <AnimatePresence mode="wait">
                <motion.h2
                  key={beat}
                  className="display text-[30px] sm:text-[44px]"
                  initial={{ opacity: 0, y: 16, filter: 'blur(4px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, y: -12, filter: 'blur(4px)' }}
                  transition={{ duration: 0.35 }}
                >
                  {current.title} <span className="dim">{current.dim}</span>
                </motion.h2>
              </AnimatePresence>
            </div>
            <ol className="grid grid-cols-6 gap-2 max-lg:hidden" aria-label="Steps">
              {BEATS.map((b, i) => (
                <li key={b.label} className="flex flex-col gap-2">
                  <StepBar progress={p} from={EDGES[i]!} to={EDGES[i + 1]!} />
                  <span
                    className={cn(
                      'font-mono text-[10px] uppercase',
                      i === beat ? 'text-headline' : 'text-dim',
                    )}
                  >
                    {b.label}
                  </span>
                </li>
              ))}
            </ol>
            <GesturePad gesture={current.gesture} hint={current.hint} />
          </div>

          <div className="relative mx-auto w-full max-w-[760px] [perspective:1400px]">
            <div className="relative aspect-[2/1] w-full">
              <Card view={f.session} style={{ y: watchY, scale: watchScale, filter: watchFilter }} />
              <Card view={f.alert} style={{ y: alertY, scale: alertScale, filter: alertFilter }} />
              <Card view={f.position} style={{ y: posY, scale: posScale, filter: posFilter }} />
              <Card
                view={f.session}
                style={{
                  x: sessionX,
                  rotate: sessionRotate,
                  opacity: sessionOpacity,
                  transformOrigin: '50% 140%',
                }}
              />
              <Card
                view={overlayView}
                className="border-[rgba(125,255,180,0.3)]"
                style={{ y: overlayY, opacity: overlayOpacity, scaleY: overlayFlip }}
              />
              <Card view={f.receipt} style={{ y: receiptY, scale: receiptScale, opacity: receiptOpacity }} />
              <motion.div
                aria-hidden
                className="pointer-events-none absolute -inset-6 rounded-[24px] bg-[radial-gradient(ellipse_at_center,rgba(52,213,154,0.22),transparent_65%)]"
                style={{ opacity: receiptGlow }}
              />
            </div>
            <p className="eyebrow mt-6 text-center">Real lens output · Hyperliquid Testnet demo</p>
          </div>
        </div>
      </div>
    </section>
  )
}

/** The actions list with the pointer on the first preset (before the ring scrolls). */
function actionsAt0(f: ReturnType<typeof demoFrames>): GlassView {
  return {
    ...f.actions,
    headerRight: '1/4',
    body: f.actions.body.map((line, i) => ({
      // The formatter writes "▶ label" for the pick and "   label" (three spaces) otherwise.
      text: i === 0 ? line.text.replace(/^ {3}/, '▶ ') : line.text.replace(/^▶ /, '   '),
      tone: i === 0 ? 'bright' : 'dim',
    })),
  }
}

/** Reduced motion: the same story as a still sequence. */
function StaticDeck({ frames: f }: { frames: ReturnType<typeof demoFrames> }) {
  const steps: { view: GlassView; label: ReactNode }[] = [
    { view: f.session, label: 'Glance' },
    { view: f.position, label: 'Swipe' },
    { view: f.actions, label: 'Tap and pick' },
    { view: f.confirm, label: 'Read back' },
    { view: f.receipt, label: 'Receipt' },
  ]
  return (
    <section id="how" className="border-b border-edge px-5 py-20 md:px-8">
      <ol className="mx-auto grid max-w-[1376px] gap-8 sm:grid-cols-2 xl:grid-cols-3">
        {steps.map((s) => (
          <li key={String(s.label)} className="flex flex-col gap-3">
            <Lens view={s.view} />
            <p className="eyebrow">{s.label}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
