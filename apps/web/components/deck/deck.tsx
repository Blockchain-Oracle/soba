'use client'

import { MARK } from '@soba/brand'
import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import { LogoMark } from '@/components/brand/logo'
import { cn } from '@/lib/utils'
import { DECK } from './copy'
import { SLIDES } from './slides'

/** The pitch itself; the slides after it are kept for questions. */
const MAIN = SLIDES.filter((s) => !s.backup).length
/** Every slide, the ones kept for questions included. */
const TOTAL = SLIDES.length
/** The pitch's length with its live demo, in seconds. */
const RUN = 95
/** Where the chosen look is kept between visits. */
const LOOK_KEY = 'soba-deck-look'
type Look = 'light' | 'dark'

const two = (n: number) => String(n).padStart(2, '0')
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${two(Math.floor(seconds % 60))}`
const share = (n: number) => `${Math.min(100, Math.max(0, n * 100)).toFixed(1)}%`

/**
 * The pitch deck at /deck: a one-minute run of seven slides, then three kept
 * for questions. One 1600 × 900 design scaled to any screen (deck.css).
 *
 * Moving: only on purpose. → ↓ Space Enter and the arrow button go on; ← ↑ go
 * back; Home, End, 1–9 and the dots jump; a swipe moves a touch screen. A click
 * on a slide does nothing, so its links can be opened while talking.
 * N opens the speaker notes; T starts the clock; L switches the light and dark
 * looks; F is full screen.
 */
export function Deck() {
  const [index, setIndex] = useState(0)
  const [notes, setNotes] = useState(false)
  const [look, setLook] = useState<Look>('light')
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const press = useRef<number | null>(null)

  const goto = useCallback((i: number) => setIndex(Math.max(0, Math.min(TOTAL - 1, i))), [])
  const go = useCallback((by: number) => setIndex((i) => Math.max(0, Math.min(TOTAL - 1, i + by))), [])

  // The address keeps the slide (#4), so a reload stays where it was. The first
  // pass reads it; every pass after that writes it.
  const read = useRef(false)
  useEffect(() => {
    if (!read.current) {
      read.current = true
      const n = Number(window.location.hash.slice(1))
      if (n >= 1 && n <= TOTAL && n - 1 !== index) {
        setIndex(n - 1)
        return
      }
    }
    window.history.replaceState(null, '', `#${index + 1}`)
  }, [index])

  // The look chosen last time, if any; light otherwise.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(LOOK_KEY) === 'dark') setLook('dark')
    } catch {
      // No storage: the light look stays.
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const key = e.key.toLowerCase()
      if (['arrowright', 'arrowdown', ' ', 'enter', 'pagedown'].includes(key)) {
        e.preventDefault()
        go(1)
      } else if (['arrowleft', 'arrowup', 'pageup', 'backspace'].includes(key)) {
        e.preventDefault()
        go(-1)
      } else if (key === 'home') goto(0)
      else if (key === 'end') goto(TOTAL - 1)
      else if (/^[1-9]$/.test(key)) goto(Number(key) - 1)
      else if (key === 'n') setNotes((on) => !on)
      else if (key === 'l') {
        setLook((now) => {
          const next: Look = now === 'light' ? 'dark' : 'light'
          try {
            window.localStorage.setItem(LOOK_KEY, next)
          } catch {
            // Private windows may refuse storage; the look still changes for this visit.
          }
          return next
        })
      } else if (key === 't') {
        setStartedAt(Date.now())
        setNow(Date.now())
      } else if (key === 'f') {
        if (document.fullscreenElement) void document.exitFullscreen()
        else void root.current?.requestFullscreen?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, goto])

  // The clock only ticks while it is on screen.
  useEffect(() => {
    if (!notes || startedAt === null) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [notes, startedAt])

  /** A touch screen moves with a swipe; a tap or a click never moves the deck. */
  const onPointerDown = (e: PointerEvent) => {
    press.current = e.pointerType === 'touch' ? e.clientX : null
  }
  const onPointerUp = (e: PointerEvent) => {
    const from = press.current
    press.current = null
    if (from === null) return
    const moved = e.clientX - from
    if (Math.abs(moved) > 48) go(moved < 0 ? 1 : -1)
  }

  const slide = SLIDES[index] ?? SLIDES[0]!
  const elapsed = startedAt === null ? 0 : Math.max(0, (now - startedAt) / 1000)
  const late = startedAt !== null && elapsed > slide.note.until

  return (
    <div ref={root} className="dk" data-theme="dark" data-look={look}>
      <div className="dk-canvas">
        <svg className="dk-wm" viewBox="0 0 64 64" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            {MARK.strokes.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
        </svg>

        <header className="dk-top">
          <div className="dk-brand">
            <LogoMark className="dk-brand-mark" />
            <b>{DECK.brand}</b>
          </div>
          <div key={slide.id} className={cn('dk-pill', slide.tone && `dk-pill-${slide.tone}`)}>
            <i />
            {slide.pill}
          </div>
        </header>

        <main className="dk-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
          {SLIDES.map((s, i) => (
            <section
              key={s.id}
              className="dk-slide"
              data-active={i === index}
              aria-hidden={i !== index}
              inert={i !== index}
            >
              <s.Body active={i === index} />
            </section>
          ))}
        </main>

        <footer className="dk-foot">
          <span className="dk-folio">{slide.backup ? 'Q&A' : `${two(index + 1)} / ${two(MAIN)}`}</span>
          <nav className="dk-nav" aria-label="Slides">
            <button
              type="button"
              className="dk-step"
              aria-label="Previous slide"
              disabled={index === 0}
              onClick={() => go(-1)}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M14.5 6 8.5 12l6 6"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div className="dk-dots">
              {SLIDES.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Slide ${i + 1}`}
                  aria-current={i === index}
                  data-backup={s.backup === true}
                  onClick={() => goto(i)}
                />
              ))}
            </div>
            <button
              type="button"
              className="dk-step"
              aria-label="Next slide"
              disabled={index === TOTAL - 1}
              onClick={() => go(1)}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="m9.5 6 6 6-6 6"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </nav>
          <span className="dk-keys" data-show={index === 0}>
            {DECK.keys}
          </span>
        </footer>
      </div>

      {notes ? (
        <aside className="dk-notes" aria-label="Speaker notes">
          <div className="dk-notes-head">
            <span>{slide.note.time}</span>
            <b data-late={late}>{startedAt === null ? 'T starts the clock' : clock(elapsed)}</b>
          </div>
          <p>{slide.note.say}</p>
          <div className="dk-pace">
            <i style={{ width: share(elapsed / RUN) }} />
            <b style={{ left: share(slide.note.until / RUN) }} />
          </div>
        </aside>
      ) : null}
    </div>
  )
}
