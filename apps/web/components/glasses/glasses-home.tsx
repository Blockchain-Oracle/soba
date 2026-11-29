'use client'

import { type Gesture, lensMenu, MENU } from '@soba/core'
import {
  ChevronDown,
  ChevronUp,
  Glasses as GlassesIcon,
  Menu as MenuIcon,
  Mic,
  MousePointerClick,
  SendHorizontal,
  Undo2,
} from 'lucide-react'
import { animate, useMotionValue } from 'motion/react'
import dynamic from 'next/dynamic'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import type { VirtualGlasses } from '@/components/sandbox/use-virtual-glasses'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { useMediaQuery, usePrefersReducedMotion } from '@/lib/use-media-query'
import { useWebGL } from '@/lib/use-webgl'
import { cn } from '@/lib/utils'
import { SimulatorJoin } from './simulator-join'

const DayCanvas = dynamic(() => import('@/components/landing/day/day-canvas'), { ssr: false })

/** The room behind the glasses: a landing plate, pre-blurred. Dim, so the lens reads. */
const SCENE = 'dusk'
const ROOM_LIGHT = 0.3
/** How long a control stays lit after it was used. */
const FLASH_MS = 450
/** Things to say that work on a demo account. */
const PHRASES = ['how am I doing today', 'long BTC with 20 dollars', 'what’s ETH at']

/**
 * Home's glasses: the G2 with its live lens, and you use it right here. It
 * opens on the pair (what a wearer sees) and zooms into the lens on the first
 * press, so every line reads. Under it, the temple (the R1 ring has the same
 * gestures): swipe, tap, double-tap, and Talk, held, which streams this
 * browser's microphone exactly as the glasses' own does. Typing goes to the
 * same place, and the answer always comes back on the lens.
 */
export function GlassesHome({
  glasses,
  member,
  className,
}: {
  glasses: VirtualGlasses
  /** A signed-in member can switch Real / Demo from the glasses' menu. */
  member: boolean
  className?: string
}) {
  const webgl = useWebGL()
  const reduced = usePrefersReducedMotion()
  const phone = useMediaQuery('(max-width: 767px)')
  const can3d = webgl !== false && !reduced && !phone
  // The pair first; the first press zooms into the lens (and the pair is one click back).
  const [zoomed, setZoomed] = useState(false)
  const [ready, setReady] = useState(false)
  const worn = useMotionValue(1)
  const daylight = useMotionValue(ROOM_LIGHT)
  const first = useRef(glasses.lastInput?.at ?? 0)
  useEffect(() => {
    if (glasses.lastInput && glasses.lastInput.at > first.current) setZoomed(true)
  }, [glasses.lastInput])
  useEffect(() => {
    const controls = animate(worn, 1, { duration: 0 })
    return () => controls.stop()
  }, [worn])

  const flat = !can3d || zoomed
  const view = glasses.view
  const empty =
    glasses.state === 'open' ? ['Opening your glasses...'] : ['Connecting to Sōba...', 'One moment']

  return (
    <section aria-label="Your glasses" className={cn('flex flex-col gap-3', className)}>
      <div
        className={cn(
          'relative w-full overflow-hidden rounded-2xl [background:var(--soba-stage)]',
          flat ? 'p-3 sm:p-5' : 'aspect-[16/10] lg:aspect-[2/1]',
        )}
      >
        {flat ? (
          <Lens view={view} empty={empty} />
        ) : (
          <>
            <picture aria-hidden>
              <source media="(orientation: portrait)" srcSet={`/scenes/${SCENE}-tall-soft.avif`} />
              <img
                src={`/scenes/${SCENE}-wide-soft.avif`}
                alt=""
                className="absolute inset-0 size-full object-cover opacity-70"
                decoding="async"
              />
            </picture>
            <div
              aria-hidden
              className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,transparent_20%,rgba(3,5,4,0.7)_100%)]"
            />
            {!ready && (
              <div className="absolute inset-0 flex items-center justify-center px-[12%]">
                <Lens view={view} empty={empty} bare className="w-full max-w-[560px]" />
              </div>
            )}
            <div
              className={cn(
                'absolute inset-0 transition-opacity duration-700',
                ready ? 'opacity-100' : 'opacity-0',
              )}
            >
              <DayCanvas
                view={view}
                worn={worn}
                daylight={daylight}
                active
                phone={false}
                centered
                onReady={() => setReady(true)}
              />
            </div>
            <button
              type="button"
              onClick={() => setZoomed(true)}
              className="absolute right-3 bottom-3 rounded-full bg-black/55 px-3 py-1.5 text-xs text-on-stage ring-1 ring-white/15 backdrop-blur hover:bg-black/70"
            >
              Zoom into the lens
            </button>
            <p className="sr-only" aria-live="polite">
              {view ? [view.headerLeft, ...view.body.map((l) => l.text)].filter(Boolean).join('. ') : ''}
            </p>
          </>
        )}
        {flat && can3d && (
          <button
            type="button"
            onClick={() => setZoomed(false)}
            className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-2xs text-on-stage-dim ring-1 ring-white/10 hover:text-on-stage"
          >
            <GlassesIcon className="size-3.5" aria-hidden />
            See the glasses
          </button>
        )}
        {glasses.state !== 'open' && (
          <p className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-2xs text-on-stage-dim">
            <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-warn" />
            {glasses.state === 'connecting' ? 'Connecting' : 'Reconnecting'}
          </p>
        )}
      </div>

      <Temple glasses={glasses} member={member} />
      <SimulatorJoin />
    </section>
  )
}

/** The temple's touch strip (and the R1 ring's), the glasses' menu, Talk, and typing to the glasses. */
export function Temple({
  glasses,
  member,
  compact = false,
}: {
  glasses: VirtualGlasses
  member: boolean
  /** Docked beside another page: the pads and Talk only. */
  compact?: boolean
}) {
  const [text, setText] = useState('')
  const listening = glasses.voice === 'listening'
  const thinking = glasses.voice === 'thinking'
  const flash = useFlash(glasses.lastInput)
  const [menuOpen, setMenuOpen] = useState(false)
  const talkHeld = useRef(false)

  // The keyboard is the temple: arrows swipe, Enter taps, Escape double-taps, Space held talks, M opens the menu.
  useEffect(() => {
    // Docked beside another page, the keyboard stays the page's (arrows scroll, Enter submits).
    if (compact) return
    const typingInField = (el: HTMLElement | null) =>
      Boolean(el?.closest('input, textarea, select, [contenteditable="true"], [role="slider"], iframe'))
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (typingInField(el) || e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.key === 'Enter' || e.key === ' ') && el?.closest('button, a, [role="menuitem"], [role="radio"]'))
        return
      if (e.key === ' ') {
        e.preventDefault()
        if (!e.repeat && !talkHeld.current) {
          talkHeld.current = true
          glasses.talk.start()
        }
        return
      }
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault()
        setMenuOpen(true)
        return
      }
      const g: Gesture | null =
        e.key === 'ArrowDown'
          ? 'down'
          : e.key === 'ArrowUp'
            ? 'up'
            : e.key === 'Enter'
              ? 'tap'
              : e.key === 'Escape'
                ? 'double'
                : null
      if (!g) return
      e.preventDefault()
      glasses.gesture(g)
    }
    const onKeyUp = (e: globalThis.KeyboardEvent) => {
      if (e.key !== ' ' || !talkHeld.current) return
      talkHeld.current = false
      glasses.talk.end()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [glasses, compact])

  const send = (words: string) => {
    if (!words.trim()) return
    glasses.say(words)
    setText('')
  }

  const talkDown = () => {
    if (talkHeld.current) return
    talkHeld.current = true
    glasses.talk.start()
  }
  const talkUp = () => {
    if (!talkHeld.current) return
    talkHeld.current = false
    glasses.talk.end()
  }

  return (
    <div className="flex flex-col gap-2">
      <fieldset className="m-0 grid grid-cols-5 gap-2 border-0 p-0" aria-label="The temple and the R1 ring">
        <Pad
          label="Swipe up"
          short="Up"
          keys="↑"
          flashing={flash === 'up'}
          onPress={() => glasses.gesture('up')}
        >
          <ChevronUp className="size-4" aria-hidden />
        </Pad>
        <Pad
          label="Swipe down"
          short="Down"
          keys="↓"
          flashing={flash === 'down'}
          onPress={() => glasses.gesture('down')}
        >
          <ChevronDown className="size-4" aria-hidden />
        </Pad>
        <Pad
          label="Tap"
          short="Tap"
          keys="Enter"
          flashing={flash === 'tap' || flash === 'send'}
          onPress={() => glasses.gesture('tap')}
        >
          <MousePointerClick className="size-4" aria-hidden />
        </Pad>
        <Pad
          label="Double-tap"
          short="Back"
          keys="Esc"
          flashing={flash === 'double'}
          onPress={() => glasses.gesture('double')}
        >
          <Undo2 className="size-4" aria-hidden />
        </Pad>
        <button
          type="button"
          aria-label="Hold to talk (hold Space)"
          onPointerDown={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId)
            talkDown()
          }}
          onPointerUp={talkUp}
          onPointerCancel={talkUp}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
              e.preventDefault()
              talkDown()
            }
          }}
          onKeyUp={(e) => {
            if (e.key === 'Enter' || e.key === ' ') talkUp()
          }}
          className={cn(
            'flex h-16 touch-none select-none flex-col items-center justify-center gap-1 rounded-lg bg-control text-ink ring-1 ring-hairline transition-[background-color,box-shadow] ring-inset hover:bg-control-hover',
            (listening || thinking || flash === 'long') && 'bg-lens/15 ring-lens/70',
          )}
        >
          <Mic className={cn('size-4', listening && 'animate-pulse text-lens')} aria-hidden />
          <span className="flex items-center gap-1 text-2xs text-muted-ink">
            {listening ? 'Listening' : thinking ? 'Working it out' : 'Hold to talk'}
            <Kbd className="hidden sm:inline-flex">Space</Kbd>
          </span>
        </button>
      </fieldset>

      {glasses.micError && (
        <p className="text-xs text-warn">
          {glasses.micError === 'denied'
            ? 'The browser blocked the microphone. Allow it for usesoba.xyz, or type below.'
            : 'No microphone found. Type below instead.'}
        </p>
      )}

      {!compact && (
        <div className="flex items-center gap-2">
          <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger className="flex h-10 shrink-0 items-center gap-2 rounded-lg bg-control px-3 text-sm font-medium text-ink ring-1 ring-hairline transition-colors ring-inset hover:bg-control-hover">
              <MenuIcon className="size-4" aria-hidden />
              Menu
              <Kbd className="hidden sm:inline-flex">M</Kbd>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
              {lensMenu('member', glasses.menuState())
                .filter((item) => member || item.id !== MENU.switchMode)
                .map((item) => (
                  <DropdownMenuItem key={item.id} onSelect={() => glasses.menu(item.id)}>
                    {item.label}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <form
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-control px-3 ring-1 ring-hairline ring-inset focus-within:ring-lens/60"
            onSubmit={(e) => {
              e.preventDefault()
              send(text)
            }}
          >
            <input
              value={text}
              disabled={thinking}
              onChange={(e) => setText(e.target.value)}
              maxLength={200}
              placeholder={thinking ? 'Working it out…' : 'Or type to your glasses: close half my ETH'}
              aria-label="Type to your glasses"
              className="h-10 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-faint focus-visible:outline-none"
            />
            <button
              type="submit"
              aria-label="Send to your glasses"
              disabled={!text.trim() || thinking}
              className="text-muted-ink transition-colors hover:text-ink disabled:opacity-40"
            >
              <SendHorizontal className="size-4" aria-hidden />
            </button>
          </form>
        </div>
      )}
      {!compact && (
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-ink">
          <span>Try saying</span>
          {PHRASES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => send(p)}
              className="rounded-full bg-control px-2.5 py-1 text-ink ring-1 ring-hairline transition-colors ring-inset hover:bg-control-hover"
            >
              “{p}”
            </button>
          ))}
        </p>
      )}
    </div>
  )
}

function Pad({
  label,
  short,
  keys,
  flashing,
  onPress,
  children,
}: {
  label: string
  short: string
  keys: string
  flashing: boolean
  onPress: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={`${label} (${keys})`}
      className={cn(
        'flex h-16 flex-col items-center justify-center gap-1 rounded-lg bg-control text-ink ring-1 ring-hairline transition-[background-color,box-shadow] ring-inset hover:bg-control-hover',
        flashing && 'bg-lens/15 ring-lens/70',
      )}
    >
      {children}
      <span className="flex items-center gap-1 text-2xs text-muted-ink">
        <span className="lg:hidden">{short}</span>
        <span className="hidden lg:inline">{label}</span>
        <Kbd className="hidden sm:inline-flex">{keys}</Kbd>
      </span>
    </button>
  )
}

/** The control just used, for a moment. */
function useFlash(last: VirtualGlasses['lastInput']): string | null {
  const [lit, setLit] = useState<string | null>(null)
  useEffect(() => {
    if (!last) return
    setLit(last.what)
    const timer = setTimeout(() => setLit(null), FLASH_MS)
    return () => clearTimeout(timer)
  }, [last])
  return lit
}
