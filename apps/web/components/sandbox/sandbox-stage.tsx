'use client'

import { type Gesture, lensMenu, MENU } from '@soba/core'
import { ChevronDown, ChevronUp, Menu as MenuIcon, Mic, MousePointerClick, Undo2 } from 'lucide-react'
import { animate, useMotionValue } from 'motion/react'
import dynamic from 'next/dynamic'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Lens } from '@/components/lens/lens'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useMediaQuery, usePrefersReducedMotion } from '@/lib/use-media-query'
import { useWebGL } from '@/lib/use-webgl'
import { cn } from '@/lib/utils'
import type { Cue } from './stories'
import type { VirtualGlasses } from './use-virtual-glasses'

const DayCanvas = dynamic(() => import('@/components/landing/day/day-canvas'), { ssr: false })

/** The room behind the glasses: a landing plate, pre-blurred (public/scenes). Dim, so the lens reads. */
const SCENE = 'dusk'
/** Indoor light: the lens reads clearly, the frame still catches the room. */
const ROOM_LIGHT = 0.3
/** Putting them on, or taking them off. */
const WEAR_S = 1.4
/** Things people say that the paper account answers or turns into a read-back. */
const PHRASES = ['close half my SOL', 'what’s my biggest risk?', 'protect all']
/** How long a control stays lit after it was used. */
const FLASH_MS = 450

type Look = '3d' | 'flat'

/**
 * The sandbox's glasses on a stage: the G2 model from the landing with the
 * live lens on it (on the table, or worn), or the flat lens to read every
 * character. Under it, the temple (the R1 ring has the same gestures), the
 * glasses' menu, and the typed microphone. A story's next step lights its
 * control; any control flashes as it's used.
 */
export function SandboxStage({
  glasses,
  cue,
  className,
}: {
  glasses: VirtualGlasses
  cue: Cue | null
  className?: string
}) {
  const webgl = useWebGL()
  const reduced = usePrefersReducedMotion()
  const phone = useMediaQuery('(max-width: 767px)')
  const can3d = webgl !== false && !reduced
  const [look, setLook] = useState<Look>('3d')
  // On a phone the 3D lens is too small to read: start flat there (the switch still offers the glasses).
  useEffect(() => {
    if (phone) setLook('flat')
  }, [phone])
  // Worn first: the lens reads at a glance, as it does on your face.
  const [wearing, setWearing] = useState(true)
  const [ready, setReady] = useState(false)
  const worn = useMotionValue(1)
  const daylight = useMotionValue(ROOM_LIGHT)

  useEffect(() => {
    const controls = animate(worn, wearing ? 1 : 0, { duration: WEAR_S, ease: [0.4, 0, 0.2, 1] })
    return () => controls.stop()
  }, [wearing, worn])

  const flat = !can3d || look === 'flat'
  const view = glasses.view
  const empty =
    glasses.state === 'open' ? ['Opening your sandbox...'] : ['Connecting to Sōba...', 'One moment']

  return (
    <section aria-label="Your glasses" className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {can3d && (
          <SegmentedControl
            label="How to show the glasses"
            size="sm"
            options={[
              { value: '3d', label: 'Glasses' },
              { value: 'flat', label: 'Flat lens' },
            ]}
            value={look}
            onChange={(v) => setLook(v as Look)}
          />
        )}
        {!flat && (
          <SegmentedControl
            label="Where the glasses are"
            size="sm"
            options={[
              { value: 'table', label: 'On the table' },
              { value: 'worn', label: 'Wear them' },
            ]}
            value={wearing ? 'worn' : 'table'}
            onChange={(v) => setWearing(v === 'worn')}
          />
        )}
      </div>

      <div
        className={cn(
          'relative w-full overflow-hidden rounded-2xl [background:var(--soba-stage)]',
          flat ? 'p-4 sm:p-6' : 'aspect-[16/10] lg:aspect-[2/1]',
        )}
      >
        {flat ? (
          <Lens view={view} empty={empty} />
        ) : (
          <>
            {/* A soft real room behind the pair (the landing's dusk plate, pre-blurred), so the green
                text floats over the world as it does on the G2, not over a void. */}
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
            {/* Until the 3D pair is drawn: the same live lens, flat (never an empty box). */}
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
                phone={phone}
                centered
                onReady={() => setReady(true)}
              />
            </div>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-[radial-gradient(ellipse_at_50%_100%,rgba(52,213,154,0.12),transparent_70%)]"
            />
            <p className="sr-only" aria-live="polite">
              {view ? [view.headerLeft, ...view.body.map((l) => l.text)].filter(Boolean).join('. ') : ''}
            </p>
          </>
        )}
        <ConnectionDot state={glasses.state} />
      </div>

      <Temple glasses={glasses} cue={cue} />
    </section>
  )
}

function ConnectionDot({ state }: { state: VirtualGlasses['state'] }) {
  if (state === 'open') return null
  return (
    <p className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-2xs text-on-stage-dim">
      <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-warn" />
      {state === 'connecting' ? 'Connecting' : 'Reconnecting'}
    </p>
  )
}

/** The temple's touch strip (and the R1 ring's): five gestures, plus the menu and the microphone. */
function Temple({ glasses, cue }: { glasses: VirtualGlasses; cue: Cue | null }) {
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const listening = glasses.voice === 'listening'
  const thinking = glasses.voice === 'thinking'
  const flash = useFlash(glasses.lastInput)
  const [menuOpen, setMenuOpen] = useState(false)

  // The keyboard is the temple: arrows swipe, Enter taps, Escape double-taps, Space talks, M opens the menu.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [contenteditable="true"], [role="slider"], iframe')) return
      // Enter and Space on a focused button press that button, never the temple too.
      if ((e.key === 'Enter' || e.key === ' ') && el?.closest('button, a, [role="menuitem"], [role="radio"]'))
        return
      if (e.metaKey || e.ctrlKey || e.altKey) return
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
                : e.key === ' '
                  ? 'long'
                  : null
      if (!g) return
      e.preventDefault()
      glasses.gesture(g)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [glasses])

  useEffect(() => {
    if (listening) {
      setText('')
      input.current?.focus()
    }
  }, [listening])

  const send = (words: string) => {
    if (!words.trim()) return
    glasses.say(words)
    setText('')
  }

  return (
    <div className="flex flex-col gap-2">
      <fieldset className="m-0 grid grid-cols-5 gap-2 border-0 p-0" aria-label="The temple and the R1 ring">
        <Pad
          label="Swipe up"
          short="Up"
          keys="↑"
          lit={cue === 'up'}
          flashing={flash === 'up'}
          onClick={() => glasses.gesture('up')}
        >
          <ChevronUp className="size-4" aria-hidden />
        </Pad>
        <Pad
          label="Swipe down"
          short="Down"
          keys="↓"
          lit={cue === 'down'}
          flashing={flash === 'down'}
          onClick={() => glasses.gesture('down')}
        >
          <ChevronDown className="size-4" aria-hidden />
        </Pad>
        <Pad
          label="Tap"
          short="Tap"
          keys="Enter"
          lit={cue === 'tap'}
          flashing={flash === 'tap' || flash === 'send'}
          onClick={() => glasses.gesture('tap')}
        >
          <MousePointerClick className="size-4" aria-hidden />
        </Pad>
        <Pad
          label="Double-tap"
          short="Back"
          keys="Esc"
          lit={cue === 'double'}
          flashing={flash === 'double'}
          onClick={() => glasses.gesture('double')}
        >
          <Undo2 className="size-4" aria-hidden />
        </Pad>
        <Pad
          label="Hold to talk"
          short="Talk"
          keys="Space"
          lit={cue === 'long'}
          flashing={flash === 'long' || listening || thinking}
          onClick={() => glasses.gesture('long')}
        >
          <Mic className="size-4" aria-hidden />
        </Pad>
      </fieldset>

      <div className="flex items-center gap-2">
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger
            className={cn(
              'flex h-10 shrink-0 items-center gap-2 rounded-lg bg-control px-3 text-sm font-medium text-ink ring-1 ring-hairline transition-colors ring-inset hover:bg-control-hover',
              cue === 'menu' && 'cue-ring',
            )}
          >
            <MenuIcon className="size-4" aria-hidden />
            Menu
            <Kbd className="hidden sm:inline-flex">M</Kbd>
          </DropdownMenuTrigger>
          {/* After a pick the keyboard goes back to the glasses, not to this button. */}
          <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
            {/* The sandbox is Practice money only: no network switch. */}
            {lensMenu('member', glasses.menuState())
              .filter((item) => item.id !== MENU.switchMode)
              .map((item) => (
                <DropdownMenuItem key={item.id} onSelect={() => glasses.menu(item.id)}>
                  {item.id === MENU.voice ? 'Speak a command' : item.label}
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {listening || thinking ? (
          <form
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-control px-3 ring-1 ring-lens/50 ring-inset"
            onSubmit={(e) => {
              e.preventDefault()
              send(text)
            }}
          >
            <Mic className="size-4 shrink-0 text-lens" aria-hidden />
            <input
              ref={input}
              value={text}
              disabled={thinking}
              onChange={(e) => {
                setText(e.target.value)
                glasses.typing(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  glasses.cancelVoice()
                }
              }}
              maxLength={200}
              placeholder={thinking ? 'Reading it...' : 'Type what you’d say, then Enter'}
              aria-label="What you'd say to your glasses"
              className="h-10 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-faint focus-visible:outline-none"
            />
          </form>
        ) : (
          <p className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs text-muted-ink">
            <span className="hidden sm:inline">Try saying</span>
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
    </div>
  )
}

function Pad({
  label,
  short,
  keys,
  lit,
  flashing,
  onClick,
  children,
}: {
  label: string
  /** What fits under the icon on a phone. */
  short: string
  keys: string
  lit: boolean
  flashing: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label} (${keys})`}
      className={cn(
        'flex h-16 flex-col items-center justify-center gap-1 rounded-lg bg-control text-ink ring-1 ring-hairline transition-[background-color,box-shadow] ring-inset hover:bg-control-hover',
        lit && 'cue-ring',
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
