'use client'

import { VENUES, type VenueId } from '@soba/core'
import { stripSlot } from '@soba/glass-format/frame'
import { ChevronDown, Clock, Ellipsis, Eye, RotateCcw, TriangleAlert } from 'lucide-react'
import {
  animate,
  cubicBezier,
  type MotionValue,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
} from 'motion/react'
import Image from 'next/image'
import Link from 'next/link'
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { buttonClasses } from '@/components/ui/button'
import { ROUTES } from '@/lib/routes'
import { usePrefersReducedMotion } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'
import { useFilmLens } from './film-lens'

/**
 * The opening, played like a film, not scrubbed by the
 * wheel. Sōba's own Home first, with its glasses card live; the camera pushes
 * into that card; the page falls away into a dotted canvas; every app's mark
 * flies into the lens and takes its place on the strip; three lines build
 * beside it. Everything on the lens is the real screen from the live demo.
 */

/** The timeline, in seconds. */
const T = {
  zoom: [0.9, 2.9],
  site: [2.4, 3.1],
  canvas: [2.5, 3.2],
  lens: [2.8, 3.5],
  /** Each mark pops onto the canvas, then flies; one after another. */
  pop: 3.1,
  fly: 3.9,
  flyStep: 0.28,
  flyFor: 0.9,
  lines: 6.6,
  lineStep: 0.55,
  end: 8.4,
} as const
/** After the film: the strip's caret keeps stepping, this often. */
const CARET_MS = 1400
const LINES = ['Eight apps.', 'One glance.', 'Riskiest first.']
/** Where the glasses card sits in the website frame, as a share of it. */
const CARD = { left: 0.6, top: 0.2, width: 0.36 }
const inOut = cubicBezier(0.65, 0, 0.35, 1)
const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

interface Box {
  x: number
  y: number
  w: number
  h: number
}

export function Hero() {
  const reduced = usePrefersReducedMotion()
  return reduced ? <StillHero /> : <FilmHero />
}

function FilmHero() {
  const lens = useFilmLens()
  const t = useMotionValue(0)
  const [landed, setLanded] = useState(0)
  const [caret, setCaret] = useState(0)
  const [done, setDone] = useState(false)
  const stage = useRef<HTMLElement>(null)
  const glass = useRef<HTMLDivElement>(null)
  // Two openings, one per screen shape: a browser on wide screens, a phone on phones.
  const frame = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const phoneFrame = useRef<HTMLDivElement>(null)
  const phoneCard = useRef<HTMLDivElement>(null)
  const [geo, setGeo] = useState<{ stage: Box; lens: Box; frame: Box; card: Box } | null>(null)
  const ready = Boolean(lens.home)

  // Where things are, measured with the frame at rest (the push is undone first), so the card's
  // lens can land exactly on the canvas lens and each mark exactly on its slot.
  const measure = useCallback(() => {
    const at = (el: Element | null, s: DOMRect): Box | null => {
      const r = el?.getBoundingClientRect()
      return r ? { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height } : null
    }
    const s = stage.current?.getBoundingClientRect()
    if (!s) return
    // The opening on screen now (the other one is display:none and measures 0 wide).
    const wide = (frame.current?.getBoundingClientRect().width ?? 0) > 0
    const box = {
      lens: at(glass.current, s),
      frame: at(wide ? frame.current : phoneFrame.current, s),
      card: at(wide ? card.current : phoneCard.current, s),
    }
    if (box.lens && box.frame && box.card)
      setGeo({
        stage: { x: 0, y: 0, w: s.width, h: s.height },
        lens: box.lens,
        frame: box.frame,
        card: box.card,
      })
  }, [])

  const play = useCallback(() => {
    setDone(false)
    t.set(0)
    let run: ReturnType<typeof animate> | undefined
    // One frame for the push to come off, then measure and roll.
    const raf = requestAnimationFrame(() => {
      measure()
      run = animate(t, T.end, { duration: T.end, ease: 'linear', onComplete: () => setDone(true) })
    })
    return () => {
      cancelAnimationFrame(raf)
      run?.stop()
    }
  }, [t, measure])
  useEffect(() => {
    if (!ready) return
    return play()
  }, [ready, play])

  // What the lens shows follows the film: marks land one by one, then the caret walks the strip.
  useMotionValueEvent(t, 'change', (s) => {
    const n = lens.order.filter((_, i) => s >= T.fly + i * T.flyStep + T.flyFor * 0.92).length
    if (n !== landed) setLanded(n)
  })
  useEffect(() => {
    if (!done) return
    const timer = setInterval(() => setCaret((c) => c + 1), CARET_MS)
    return () => clearInterval(timer)
  }, [done])

  // A new window size: measure again (the canvas lens never moves with the push, so it's exact).
  useLayoutEffect(() => {
    measure()
    const ro = new ResizeObserver(() => {
      if (t.get() === 0) measure()
      else
        setGeo((g) => {
          const s = stage.current?.getBoundingClientRect()
          const l = glass.current?.getBoundingClientRect()
          return g && s && l
            ? {
                ...g,
                stage: { x: 0, y: 0, w: s.width, h: s.height },
                lens: { x: l.left - s.left, y: l.top - s.top, w: l.width, h: l.height },
              }
            : g
        })
    })
    if (stage.current) ro.observe(stage.current)
    return () => ro.disconnect()
  }, [measure, t])

  // The push: the glasses card grows and travels until its lens sits exactly on the canvas lens.
  const push = geo
    ? {
        scale: geo.lens.w / geo.card.w,
        x: centre(geo.lens).x - centre(geo.card).x,
        y: centre(geo.lens).y - centre(geo.card).y,
        origin: `${centre(geo.card).x - geo.frame.x}px ${centre(geo.card).y - geo.frame.y}px`,
      }
    : { scale: 1, x: 0, y: 0, origin: '50% 50%' }
  // Read through a ref: the target is measured after the first render, and a resize can move it.
  const target = useRef(push)
  target.current = push
  const pushed = (s: number) => inOut(Math.min(1, Math.max(0, (s - T.zoom[0]) / (T.zoom[1] - T.zoom[0]))))
  const zoom = useTransform(t, (s) => 1 + (target.current.scale - 1) * pushed(s))
  const zoomX = useTransform(t, (s) => target.current.x * pushed(s))
  const zoomY = useTransform(t, (s) => target.current.y * pushed(s))
  const site = useTransform(t, [...T.site], [1, 0])
  const siteRest = useTransform(t, [T.zoom[0], T.site[0]], [1, 0])
  const canvas = useTransform(t, [...T.canvas], [0, 1])

  return (
    <section
      data-theme="dark"
      ref={stage}
      aria-labelledby="promise"
      className="stage relative h-dvh min-h-[600px] overflow-hidden"
    >
      <h1 id="promise" className="sr-only">
        Sōba: your trading day on Even Realities G2 glasses. Eight apps, one glance, riskiest first.
      </h1>

      {/* 1 · Sōba's own Home, its glasses card live: in a browser, or on a phone held up. */}
      <motion.div
        style={{ opacity: site }}
        className="absolute inset-0 flex items-center justify-center px-4 pt-[clamp(104px,13vh,120px)] pb-[3vh]"
        aria-hidden
      >
        <motion.div
          ref={frame}
          style={{ scale: zoom, x: zoomX, y: zoomY, transformOrigin: push.origin }}
          className="relative aspect-[16/9] w-[min(1180px,94vw,calc((100dvh-150px)*16/9))] overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d0f] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)] max-md:hidden"
        >
          <SiteFrame lens={lens} card={card} rest={siteRest} />
        </motion.div>
        <motion.div
          ref={phoneFrame}
          style={{ scale: zoom, x: zoomX, y: zoomY, transformOrigin: push.origin }}
          className="relative h-[min(680px,calc(100dvh-140px))] w-[min(340px,88vw)] overflow-hidden rounded-[44px] border-[7px] border-[#1b201f] bg-[#0b0d0f] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.95)] md:hidden"
        >
          <PhoneFrame lens={lens} card={phoneCard} rest={siteRest} />
        </motion.div>
      </motion.div>

      {/* 2 · The page falls away: a dotted canvas, the lens, every app flying in. */}
      <motion.div style={{ opacity: canvas }} className="absolute inset-0 bg-[#0b0f0e]">
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(rgba(200,240,220,0.09)_1px,transparent_1.2px)] [background-size:14px_14px]"
        />
        <div className="absolute top-1/2 right-[5%] w-[min(640px,50vw)] -translate-y-1/2 max-md:top-[47%] max-md:right-1/2 max-md:w-[92vw] max-md:translate-x-1/2">
          <div className="rounded-xl border border-lens/30 p-2 shadow-[0_0_80px_-24px_rgba(125,255,180,0.5)]">
            <div ref={glass}>
              <Lens view={lens.apps(caret, landed)} bare />
            </div>
          </div>
        </div>
        <div className="absolute top-1/2 left-[6%] -translate-y-1/2 max-md:top-[max(118px,14%)] max-md:left-6 max-md:translate-y-0">
          {LINES.map((line, i) => (
            <KineticLine key={line} text={line} t={t} at={T.lines + i * T.lineStep} />
          ))}
          <WaysIn t={t} className="mt-8 max-md:hidden" />
        </div>
        {/* On a phone the two ways in sit in the thumb's reach, under the lens. */}
        <WaysIn
          t={t}
          className="absolute inset-x-5 bottom-[max(112px,15vh)] grid grid-cols-2 md:hidden"
          wide
        />
        {geo && lens.order.map((id, i) => <FlyingMark key={id} id={id} i={i} t={t} geo={geo} />)}
      </motion.div>

      {/* After the film: watch it again, or scroll into the day. */}
      <motion.div
        initial={false}
        animate={{ opacity: done ? 1 : 0 }}
        className="pointer-events-none absolute inset-x-0 bottom-6 flex items-center justify-center max-md:bottom-[max(28px,6vh)]"
      >
        <p className="flex flex-col items-center gap-1 text-sm text-on-stage-dim max-md:text-base">
          Scroll into the day
          <ChevronDown className="size-4 animate-bounce" aria-hidden />
        </p>
      </motion.div>
      {done && (
        <button
          type="button"
          onClick={() => {
            setLanded(0)
            play()
          }}
          className="absolute right-5 bottom-5 inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-3 py-1.5 text-xs text-on-stage-dim backdrop-blur transition-colors hover:text-on-stage md:right-10"
        >
          <RotateCcw className="size-3.5" aria-hidden /> Replay
        </button>
      )}
    </section>
  )
}

/**
 * Sōba's Home in a browser frame: the sidebar, the apps with their marks, the
 * glasses card live. As the push starts, everything but the card dims away.
 */
function SiteFrame({
  lens,
  card,
  rest,
}: {
  lens: ReturnType<typeof useFilmLens>
  card: RefObject<HTMLDivElement | null>
  rest: MotionValue<number>
}) {
  const home = lens.home
  const rows = home?.layout?.kind === 'home' ? home.layout.rows : []
  return (
    <>
      <motion.div style={{ opacity: rest }} className="absolute inset-0">
        <div className="absolute inset-y-0 left-0 w-[15%] border-r border-white/5 bg-[#0e1012] p-[1.6%]">
          <p className="text-[clamp(10px,1.3vw,15px)] font-semibold text-on-stage">Sōba</p>
          {['Home', 'Markets', 'Activity', 'Automate', 'Settings'].map((s, i) => (
            <p
              key={s}
              className={`mt-[9%] rounded-md px-[8%] py-[5%] text-[clamp(8px,0.95vw,12px)] ${i === 0 ? 'bg-white/8 text-on-stage' : 'text-on-stage-dim'}`}
            >
              {s}
            </p>
          ))}
        </div>
        <div className="absolute top-[6%] left-[18%] w-[38%]">
          <p className="text-[clamp(11px,1.5vw,20px)] font-semibold text-on-stage">Home</p>
          <p className="text-[clamp(8px,0.9vw,12px)] text-on-stage-dim">{home?.headerLeft ?? ''}</p>
          <ul className="mt-[5%] grid gap-[3%]">
            {rows.map((r) => (
              <li
                key={r.text}
                className="flex items-center gap-[4%] rounded-lg bg-white/[0.04] px-[4%] py-[3%]"
              >
                {r.venue && (
                  <Image
                    src={VENUE_LOGOS[r.venue]}
                    alt=""
                    width={28}
                    height={28}
                    className="size-[clamp(14px,1.8vw,26px)] rounded-md"
                  />
                )}
                <span className="flex-1 truncate text-[clamp(8px,1vw,13px)] text-on-stage">{r.text}</span>
                <span className="text-[clamp(8px,1vw,13px)] text-on-stage-dim tabular-nums">{r.value}</span>
              </li>
            ))}
          </ul>
        </div>
      </motion.div>
      <div
        className="absolute rounded-xl border border-white/8 bg-[#0f1113] p-[1.2%]"
        style={{ left: `${CARD.left * 100}%`, top: `${CARD.top * 100}%`, width: `${CARD.width * 100}%` }}
      >
        <motion.p
          style={{ opacity: rest }}
          className="mb-[3%] text-[clamp(7px,0.85vw,11px)] text-on-stage-dim"
        >
          Your glasses · live
        </motion.p>
        <div ref={card}>
          <Lens view={home} bare />
        </div>
      </div>
    </>
  )
}

/**
 * Sōba's Home as a phone shows it: the glasses card on top, the apps under it
 * with their marks and money, the tab bar at the bottom. The whole screen is
 * used, the way the app is.
 */
function PhoneFrame({
  lens,
  card,
  rest,
}: {
  lens: ReturnType<typeof useFilmLens>
  card: RefObject<HTMLDivElement | null>
  rest: MotionValue<number>
}) {
  const home = lens.home
  const rows = home?.layout?.kind === 'home' ? home.layout.rows : []
  const big = home?.layout?.kind === 'home' ? home.layout.big : ''
  const caption = home?.layout?.kind === 'home' ? home.layout.caption : ''
  return (
    <div className="flex h-full flex-col px-4 pt-3 pb-2">
      <motion.div style={{ opacity: rest }}>
        <div className="mx-auto h-5 w-24 rounded-full bg-black" />
        <div className="mt-4 flex items-baseline justify-between">
          <p className="text-xl font-semibold text-on-stage">Home</p>
          <p className="text-xs text-on-stage-dim">{home?.headerLeft ?? ''}</p>
        </div>
        <p className="mt-3 text-3xl font-semibold tracking-tight text-on-stage tabular-nums">{big}</p>
        <p className="text-xs text-on-stage-dim">{caption}</p>
      </motion.div>
      <div className="mt-4 rounded-2xl border border-white/8 bg-[#0f1113] p-2.5">
        <motion.p style={{ opacity: rest }} className="mb-2 text-[11px] text-on-stage-dim">
          Your glasses · live
        </motion.p>
        <div ref={card}>
          <Lens view={home} bare />
        </div>
      </div>
      <motion.div style={{ opacity: rest }} className="mt-4 flex min-h-0 flex-1 flex-col">
        <ul className="grid gap-2">
          {rows.map((r) => (
            <li key={r.text} className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
              {r.venue ? (
                <Image
                  src={VENUE_LOGOS[r.venue]}
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 rounded-lg"
                />
              ) : (
                <RowIcon text={r.text} />
              )}
              <span className="flex-1 truncate text-sm text-on-stage">{r.text}</span>
              <span className="text-sm text-on-stage-dim tabular-nums">{r.value}</span>
            </li>
          ))}
        </ul>
        <nav className="mt-auto grid grid-cols-4 border-t border-white/6 pt-2 text-center text-[11px]">
          {['Home', 'Markets', 'Activity', 'Settings'].map((tab, i) => (
            <span key={tab} className={i === 0 ? 'text-on-stage' : 'text-on-stage-dim'}>
              {tab}
            </span>
          ))}
        </nav>
      </motion.div>
    </div>
  )
}

/**
 * One app's mark, large: it pops onto the canvas in a grid, then flies in an
 * arc into its slot on the lens, shrinking to the size the lens draws it,
 * and hands over to the lens's own mark as it lands.
 */
function FlyingMark({
  id,
  i,
  t,
  geo,
}: {
  id: VenueId
  i: number
  t: MotionValue<number>
  geo: { stage: Box; lens: Box }
}) {
  const phone = geo.stage.w < 768
  const tile = phone ? 64 : 84
  const gap = phone ? 14 : 18
  const cols = 4
  const gridW = cols * tile + (cols - 1) * gap
  // Wide screens: a grid left of the lens. Phones: under the lens, filling the screen's lower half,
  // and the marks fly up into it.
  const gridX = phone ? (geo.stage.w - gridW) / 2 : geo.stage.w * 0.06
  const gridY = phone
    ? Math.min(geo.lens.y + geo.lens.h + 56, geo.stage.h - (2 * tile + gap) - 110)
    : geo.stage.h / 2 - (2 * tile + gap) / 2
  const from = { x: gridX + (i % cols) * (tile + gap), y: gridY + Math.floor(i / cols) * (tile + gap) }
  const slot = stripSlot(i)
  const k = geo.lens.w / 576
  const size = slot.size * k
  const to = { x: geo.lens.x + slot.x * k, y: geo.lens.y + slot.y * k }
  const pop = T.pop + i * 0.07
  const fly = T.fly + i * T.flyStep

  const p = useTransform(t, [fly, fly + T.flyFor], [0, 1], { clamp: true, ease: inOut })
  const appear = useTransform(t, [pop, pop + 0.35], [0, 1], { clamp: true })
  const x = useTransform(p, (v) => from.x + (to.x - from.x) * v)
  // An arc: up and over, the way a card is tossed; before that, a small rise as it pops in.
  const y = useTransform([p, appear], ([v, a]) => {
    const f = v as number
    return from.y + (to.y - from.y) * f - Math.sin(f * Math.PI) * (phone ? 40 : 90) + (1 - (a as number)) * 14
  })
  const scale = useTransform(p, [0, 1], [1, size / tile])
  const rotate = useTransform(p, [0, 0.5, 1], [0, i % 2 ? 8 : -8, 0])
  const leave = useTransform(t, [fly + T.flyFor * 0.88, fly + T.flyFor], [1, 0], { clamp: true })
  const opacity = useTransform([appear, leave], ([a, l]) => (a as number) * (l as number))
  const glow = useTransform(p, [0, 0.6, 1], [0, 0.4, 1])

  return (
    <motion.div
      aria-hidden
      style={{ x, y, scale, rotate, opacity, width: tile, height: tile }}
      className="absolute top-0 left-0 origin-top-left"
    >
      <Image
        src={VENUE_LOGOS[id]}
        alt=""
        width={tile * 2}
        height={tile * 2}
        className="size-full rounded-[22%] shadow-[0_12px_40px_-12px_rgba(0,0,0,0.8)]"
      />
      <motion.span
        style={{ opacity: glow }}
        className="absolute inset-0 rounded-[22%] shadow-[0_0_28px_6px_rgba(125,255,180,0.55)]"
      />
      <span className="sr-only">{VENUES[id].name}</span>
    </motion.div>
  )
}

/** Home's rows that aren't an app get the mark the app gives them. */
function RowIcon({ text }: { text: string }) {
  const Icon = /^needs/i.test(text)
    ? TriangleAlert
    : /^watch/i.test(text)
      ? Eye
      : /^activity/i.test(text)
        ? Clock
        : Ellipsis
  return (
    <span className="grid size-7 place-items-center rounded-lg bg-white/6 text-on-stage-dim">
      <Icon className="size-4" strokeWidth={1.75} aria-hidden />
    </span>
  )
}

/** Try free and Get started: there from the first moment, so nobody waits for the film to find the way in. */
function WaysIn({
  t,
  className,
  wide = false,
}: {
  t: MotionValue<number>
  className?: string
  wide?: boolean
}) {
  // A short fade at the very start: the film plays on, the way in never waits for it.
  const at = 0.2
  const opacity = useTransform(t, [at, at + 0.5], [0, 1], { clamp: true })
  const y = useTransform(t, [at, at + 0.5], [12, 0], { clamp: true })
  // Not clickable before they're seen.
  const pointerEvents = useTransform(opacity, (o) => (o > 0.5 ? 'auto' : 'none'))
  return (
    <motion.div style={{ opacity, y, pointerEvents }} className={cn('flex gap-2.5', className)}>
      <Link
        href={ROUTES.try}
        className={buttonClasses('primary', 'md', cn('rounded-full px-5', wide && 'w-full'))}
      >
        Try free
      </Link>
      <Link
        href={ROUTES.signIn}
        className={cn(
          'inline-flex h-12 items-center justify-center rounded-full border border-white/12 bg-white/5 px-5 font-medium text-on-stage transition-colors hover:bg-white/10',
          wide && 'w-full',
        )}
      >
        Get started
      </Link>
    </motion.div>
  )
}

function KineticLine({ text, t, at }: { text: string; t: MotionValue<number>; at: number }) {
  const opacity = useTransform(t, [at, at + 0.45], [0, 1], { clamp: true })
  const y = useTransform(t, [at, at + 0.45], [16, 0], { clamp: true })
  return (
    <motion.p
      style={{ opacity, y }}
      className="text-[clamp(36px,4.4vw,60px)] leading-[1.08] font-semibold tracking-[-0.02em] text-on-stage"
    >
      {text}
    </motion.p>
  )
}

/** Without motion: the last frame of the opening, as one still. */
function StillHero() {
  const lens = useFilmLens()
  return (
    <section
      data-theme="dark"
      aria-labelledby="promise"
      className="stage relative grid min-h-[80dvh] items-center gap-10 bg-[#0b0f0e] px-5 pt-32 pb-16 md:grid-cols-2 md:px-10"
    >
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(rgba(200,240,220,0.09)_1px,transparent_1.2px)] [background-size:14px_14px]"
      />
      <h1 id="promise" className="sr-only">
        Sōba: your trading day on Even Realities G2 glasses. Eight apps, one glance, riskiest first.
      </h1>
      <div className="relative" aria-hidden>
        {LINES.map((line) => (
          <p
            key={line}
            className="text-[clamp(30px,4.4vw,60px)] leading-[1.08] font-semibold tracking-[-0.02em] text-on-stage"
          >
            {line}
          </p>
        ))}
      </div>
      <div className="relative rounded-xl border border-lens/30 p-2">
        <Lens view={lens.apps(0)} bare />
      </div>
      <div className="relative flex gap-2.5 md:col-span-2">
        <Link href={ROUTES.try} className={buttonClasses('primary', 'md', 'rounded-full px-5')}>
          Try free
        </Link>
        <Link
          href={ROUTES.signIn}
          className="inline-flex h-12 items-center justify-center rounded-full border border-white/12 bg-white/5 px-5 font-medium text-on-stage transition-colors hover:bg-white/10"
        >
          Get started
        </Link>
      </div>
    </section>
  )
}
