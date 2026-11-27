'use client'

import type { GlassView, VenueId } from '@soba/core'
import { motion, useInView, useMotionValue, useMotionValueEvent, useScroll } from 'motion/react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { useMediaQuery, usePrefersReducedMotion } from '@/lib/use-media-query'
import { useWebGL } from '@/lib/use-webgl'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'
import { dotMatrix } from '../day/fonts'
import { CHAPTER_VH, CHAPTERS, type Chapter } from './chapters'
import { useFilmLens } from './film-lens'

const FilmCanvas = dynamic(() => import('./film-canvas'), { ssr: false })

const N = CHAPTERS.length
/** A short run-up before the first chapter, in viewport heights: the glasses go on by themselves. */
const ENTER_VH = 20
const TRACK_VH = ENTER_VH + N * CHAPTER_VH
/** One beat of the lens (the selection steps, words stream, prices move), in milliseconds. */
const BEAT_MS = 500

const VENUE_NAME: Record<VenueId | 'telegram', string> = {
  hyperliquid: 'Hyperliquid',
  polymarket: 'Polymarket',
  trust: 'Trust Wallet',
  gram: 'Gram Wallet',
  binance: 'Binance',
  bybit: 'Bybit',
  okx: 'OKX',
  coinbase: 'Coinbase',
  telegram: 'Telegram',
}
const LOGO: Record<VenueId | 'telegram', string> = { ...VENUE_LOGOS, telegram: '/logos/telegram.svg' }

/** Where chapter `i` starts, as a page scroll offset. */
function chapterStart(track: HTMLElement, i: number): number {
  const top = track.getBoundingClientRect().top + window.scrollY
  return top + ((ENTER_VH + i * CHAPTER_VH + 2) / 100) * window.innerHeight
}

const film = (id: string, phone: boolean, ext: 'mp4' | 'avif') => `/film/${id}${phone ? '-720' : ''}.${ext}`

/**
 * The day, through the lens (plan R7, Part B; Abu's picks l1, l2, l4): a
 * sticky stage on native scroll, one snap per chapter, so one flick of the
 * wheel moves the day on. Nothing waits for the wheel: the glasses go on by
 * themselves as the film arrives, the chapter's clip plays and loops, the
 * camera eases between the two framings, and the lens moves on its own beat
 * (the selection steps, words stream, prices move). A rail of times names
 * where you are; each chapter has its pill and its apps.
 */
export function FilmStory() {
  const track = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] })
  const views = useFilmLens()
  const phone = useMediaQuery('(max-width: 767px)')
  const webgl = useWebGL()
  const reduced = usePrefersReducedMotion()
  const active = useInView(track, { margin: '200px' })
  const [index, setIndex] = useState(-1)
  const [ready, setReady] = useState(false)

  // The camera eases to each target on its own (film-canvas damps them): these are targets, not scrubs.
  const worn = useMotionValue(0)
  const zoom = useMotionValue(0)
  const daylight = useMotionValue(CHAPTERS[0]?.daylight ?? 0.5)
  const [on, setOn] = useState(false)
  const [beat, setBeat] = useState(0)

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    // The moment the film pins, the glasses go on; scrolled back above it, they come off.
    const pinned = v > 0.001
    if (pinned !== on) setOn(pinned)
    const vh = v * TRACK_VH - ENTER_VH
    const next = !pinned ? -1 : Math.max(0, Math.min(N - 1, Math.floor(vh / CHAPTER_VH)))
    if (next !== index) setIndex(next)
  })
  const chapter = index >= 0 ? CHAPTERS[index] : undefined
  useEffect(() => {
    worn.set(on ? 1 : 0)
    zoom.set(chapter?.framing === 'full' ? 1 : 0)
    daylight.set(chapter?.daylight ?? CHAPTERS[0]?.daylight ?? 0.5)
  }, [on, chapter, worn, zoom, daylight])

  // Each chapter's lens runs on its own beat from the moment it arrives.
  useEffect(() => {
    setBeat(0)
    if (!chapter || !active) return
    const timer = setInterval(() => setBeat((b) => b + 1), BEAT_MS)
    return () => clearInterval(timer)
  }, [chapter, active])

  const view: GlassView | null = chapter ? views.beat(chapter.lens, beat) : views.home

  const jump = (i: number) =>
    track.current &&
    window.scrollTo({ top: chapterStart(track.current, i), behavior: reduced ? 'auto' : 'smooth' })

  // Inside the film, every deliberate scroll moves the day on: when the wheel or the finger rests
  // between two chapters, the page glides on to the next one in the direction it was going (never
  // back to where it started). Outside the film the page scrolls as usual.
  useEffect(() => {
    if (reduced || webgl === false) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let from = window.scrollY
    let gliding = false
    const settle = () => {
      const el = track.current
      if (!el) return
      const vh = window.innerHeight / 100
      const into = window.scrollY - (el.getBoundingClientRect().top + window.scrollY)
      const at = (into / vh - ENTER_VH) / CHAPTER_VH
      const moved = window.scrollY - from
      from = window.scrollY
      if (gliding) {
        gliding = false
        return
      }
      // Above the first chapter or past the last one: the page is the visitor's.
      if (into < 0 || at > N - 1 + 0.5) return
      const step =
        Math.abs(moved) < 4 ? Math.round(at) : moved > 0 ? Math.ceil(at - 0.04) : Math.floor(at + 0.04)
      const goal = chapterStart(el, Math.max(0, Math.min(N - 1, step)))
      if (Math.abs(goal - window.scrollY) < 6) return
      gliding = true
      from = goal
      window.scrollTo({ top: goal, behavior: 'smooth' })
    }
    const onScroll = () => {
      clearTimeout(timer)
      timer = setTimeout(settle, 140)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', onScroll)
    }
  }, [reduced, webgl])

  if (reduced || webgl === false) return <StillFilm views={views} phone={phone} />

  return (
    <section
      ref={track}
      id="film"
      aria-labelledby="film-title"
      className="relative"
      style={{ height: `${TRACK_VH + 40}vh` }}
    >
      <div className="stage sticky top-0 h-dvh overflow-hidden">
        <h2 id="film-title" className="sr-only">
          One day with Sōba, through the right lens
        </h2>
        <div
          className={cn(
            'absolute inset-0 transition-opacity duration-1000',
            on ? 'opacity-100 delay-500' : 'opacity-0',
          )}
          aria-hidden
        >
          {CHAPTERS.map((c, i) => (
            <ChapterVideo
              key={c.id}
              chapter={c}
              phone={phone}
              on={active && i === Math.max(0, index)}
              near={Math.abs(i - Math.max(0, index)) <= 1}
            />
          ))}
          {/* The world is light behind light: a gentle grade keeps the lens readable by day. */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,transparent_30%,rgba(3,5,4,0.55)_100%)]" />
        </div>

        {webgl && (
          <div
            className={cn(
              'absolute inset-0 transition-opacity duration-700',
              ready ? 'opacity-100' : 'opacity-0',
            )}
          >
            <FilmCanvas
              view={view}
              worn={worn}
              zoom={zoom}
              daylight={daylight}
              night={(chapter?.daylight ?? 1) < 0.2}
              active={active}
              phone={phone}
              onReady={() => setReady(true)}
            />
          </div>
        )}

        <ChapterRail index={index} onJump={jump} phone={phone} />

        {chapter && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 px-5 pb-6 md:px-10 md:pb-9">
            <motion.div
              key={chapter.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="max-w-[460px]"
            >
              <p className={cn(dotMatrix.className, 'text-3xl text-on-stage md:text-4xl')}>{chapter.time}</p>
              <p className="text-heading mt-1 text-on-stage">{chapter.line}</p>
            </motion.div>
            <p className="hidden self-end rounded-md bg-black/55 px-3 py-1.5 text-sm text-on-stage backdrop-blur md:block">
              {chapter.pill}
            </p>
            <Credit chapter={chapter} />
          </div>
        )}
        {/* The lens's words, for screen readers and for reading without the 3D. */}
        <p className="sr-only" aria-live="polite">
          {chapter ? `${chapter.time}. ${chapter.pill}. ${chapter.line}` : ''}
          {view
            ? ` Glasses display: ${[view.headerLeft, ...view.body.map((l) => l.text), view.hint].join('. ')}`
            : ''}
        </p>
      </div>
    </section>
  )
}

/** One chapter's clip: only the current one and its neighbours load; only the current one plays. */
function ChapterVideo({
  chapter,
  phone,
  on,
  near,
}: {
  chapter: Chapter
  phone: boolean
  on: boolean
  near: boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (on) void video.play().catch(() => {})
    else video.pause()
  }, [on])
  return (
    <video
      ref={ref}
      className={cn(
        'absolute inset-0 size-full object-cover transition-opacity duration-700',
        on ? 'opacity-100' : 'opacity-0',
      )}
      src={near ? film(chapter.id, phone, 'mp4') : undefined}
      poster={film(chapter.id, phone, 'avif')}
      muted
      playsInline
      loop
      preload={on ? 'auto' : near ? 'metadata' : 'none'}
    />
  )
}

/** Where you are in the day (l2): every time and its feature; a click goes there. */
function ChapterRail({
  index,
  onJump,
  phone,
}: {
  index: number
  onJump: (i: number) => void
  phone: boolean
}) {
  if (phone)
    return (
      <nav
        aria-label="The day"
        className="absolute inset-x-0 top-[calc(env(safe-area-inset-top,0px)+72px)] flex justify-center gap-1.5"
      >
        {CHAPTERS.map((c, i) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onJump(i)}
            aria-label={`${c.time} · ${c.pill}`}
            aria-current={i === index ? 'step' : undefined}
            className={cn(
              'h-1 rounded-full transition-all',
              i === index ? 'w-6 bg-on-stage' : 'w-2 bg-on-stage/35',
            )}
          />
        ))}
      </nav>
    )
  return (
    <nav aria-label="The day" className="absolute top-1/2 left-6 -translate-y-1/2 md:left-10">
      <ol className="grid gap-1">
        {CHAPTERS.map((c, i) => {
          const on = i === index
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onJump(i)}
                aria-current={on ? 'step' : undefined}
                className={cn(
                  'group flex items-center gap-3 rounded-md py-1 pr-2 text-left transition-colors',
                  on ? 'text-on-stage' : 'text-on-stage/40 hover:text-on-stage/75',
                )}
              >
                <span
                  className={cn(
                    'h-5 w-0.5 rounded-full transition-colors',
                    on ? 'bg-lens' : 'bg-transparent',
                  )}
                />
                <span className="w-11 font-mono text-xs tabular-nums">{c.time}</span>
                <span className={cn('text-sm', on && 'font-medium')}>{c.pill}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function Credit({ chapter }: { chapter: Chapter }) {
  const ids = chapter.credit === 'all' ? null : chapter.credit
  return (
    <div className="hidden items-center gap-2 self-end text-xs text-on-stage/75 md:flex">
      {ids ? (
        ids.map((id) => (
          <span key={id} className="flex items-center gap-1.5">
            <Image src={LOGO[id]} alt="" width={16} height={16} className="size-4 rounded-[4px]" />
            {VENUE_NAME[id]}
          </span>
        ))
      ) : (
        <span>All your apps</span>
      )}
    </div>
  )
}

/** Without motion or WebGL: each chapter as its still, with the real lens drawn flat on it. */
function StillFilm({ views, phone }: { views: ReturnType<typeof useFilmLens>; phone: boolean }) {
  return (
    <section aria-labelledby="film-title" className="stage px-4 py-16 md:px-10">
      <h2 id="film-title" className="text-display text-center text-on-stage">
        One day with Sōba
      </h2>
      <ol className="mx-auto mt-10 grid max-w-[1100px] gap-10">
        {CHAPTERS.map((c) => (
          <li key={c.id} className="relative overflow-hidden rounded-2xl">
            <Image
              src={film(c.id, phone, 'avif')}
              alt=""
              width={1920}
              height={1080}
              className="aspect-video w-full object-cover"
            />
            <div className="absolute inset-x-[18%] top-[10%]">
              <Lens view={views[c.lens]} bare light />
            </div>
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-5">
              <p className={cn(dotMatrix.className, 'text-2xl text-on-stage')}>{c.time}</p>
              <p className="text-heading text-on-stage">{c.line}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
