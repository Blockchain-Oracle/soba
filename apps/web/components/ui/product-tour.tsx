'use client'

import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Product Tour (21st.dev, @laziekiki), on Sōba's tokens: the page dims and a
 * spotlight glides across real elements with a card beside each. Keyboard
 * driven (→/Enter next, ← back, Esc closes), focus stays in the card,
 * reduced-motion aware. A step whose target isn't on screen (a phone with the
 * sidebar closed) shows its card in the middle instead.
 */

export interface TourStep {
  /** CSS selector of the element to light up; none centres the card. */
  target?: string
  title: string
  content: ReactNode
}

type Rect = { top: number; left: number; width: number; height: number }

const SPRING = { type: 'spring' as const, stiffness: 320, damping: 32, mass: 0.7 }
const GAP = 14
const PAD = 8

function visibleRect(selector: string | undefined): Rect | null {
  if (!selector) return null
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return null
  return { top: r.top, left: r.left, width: r.width, height: r.height }
}

export function ProductTour({
  steps,
  open,
  onClose,
}: {
  steps: TourStep[]
  open: boolean
  /** Finished or skipped: either way, it has been seen. */
  onClose: () => void
}) {
  const reduce = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [card, setCard] = useState({ w: 340, h: 180 })
  const [vp, setVp] = useState({ w: 1024, h: 768 })
  const cardRef = useRef<HTMLDivElement>(null)
  const step = steps[index]
  const last = index === steps.length - 1

  const close = useCallback(() => {
    setIndex(0)
    onClose()
  }, [onClose])
  const next = useCallback(() => (last ? close() : setIndex((i) => i + 1)), [last, close])
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), [])

  useEffect(() => {
    if (!open) return
    const measure = () => {
      setVp({ w: window.innerWidth, h: window.innerHeight })
      setRect(visibleRect(step?.target))
    }
    if (step?.target) {
      document
        .querySelector(step.target)
        ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
    }
    measure()
    const settle = window.setTimeout(measure, reduce ? 0 : 320)
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    return () => {
      window.clearTimeout(settle)
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [open, step, reduce])

  useLayoutEffect(() => {
    const r = cardRef.current?.getBoundingClientRect()
    if (r) setCard({ w: r.width, h: r.height })
  }, [index, open, rect])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        back()
      } else if (e.key === 'Tab') {
        const f = cardRef.current?.querySelectorAll<HTMLElement>('button, [href]')
        if (!f?.length) return
        const first = f[0]!
        const end = f[f.length - 1]!
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          end.focus()
        } else if (!e.shiftKey && document.activeElement === end) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, next, back, close])

  useEffect(() => {
    if (!open) return
    const t = window.setTimeout(
      () => cardRef.current?.querySelector<HTMLElement>('[data-tour-primary]')?.focus(),
      40,
    )
    return () => window.clearTimeout(t)
  }, [open, index])

  if (!open || !step || typeof document === 'undefined') return null

  // Below the target if it fits, else above, else beside it; centred without one.
  let left = vp.w / 2 - card.w / 2
  let top = vp.h / 2 - card.h / 2
  if (rect) {
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    if (rect.top + rect.height + GAP + PAD + card.h < vp.h) {
      left = cx - card.w / 2
      top = rect.top + rect.height + GAP + PAD
    } else if (rect.top - GAP - PAD - card.h > 0) {
      left = cx - card.w / 2
      top = rect.top - GAP - PAD - card.h
    } else if (rect.left + rect.width + GAP + PAD + card.w < vp.w) {
      left = rect.left + rect.width + GAP + PAD
      top = cy - card.h / 2
    } else {
      left = rect.left - GAP - PAD - card.w
      top = cy - card.h / 2
    }
  }
  left = Math.min(Math.max(12, left), vp.w - 12 - card.w)
  top = Math.min(Math.max(12, top), vp.h - 12 - card.h)
  const spot = rect
    ? {
        top: rect.top - PAD,
        left: rect.left - PAD,
        width: rect.width + PAD * 2,
        height: rect.height + PAD * 2,
      }
    : null

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="tour"
        className="fixed inset-0 z-[100]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reduce ? 0 : 0.2 }}
        role="dialog"
        aria-modal="true"
        aria-label={step.title}
      >
        {spot ? (
          <motion.div
            className="pointer-events-none absolute rounded-xl ring-2 ring-accent/70 [box-shadow:0_0_0_9999px_var(--soba-scrim)]"
            initial={false}
            animate={spot}
            transition={reduce ? { duration: 0 } : SPRING}
          />
        ) : (
          <div className="pointer-events-none absolute inset-0 [background:var(--soba-scrim)]" />
        )}
        <motion.div
          ref={cardRef}
          className="absolute w-[340px] max-w-[calc(100vw-24px)] rounded-xl bg-surface p-4 shadow-lg ring-1 ring-hairline"
          initial={reduce ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1, left, top }}
          transition={reduce ? { duration: 0 } : SPRING}
          style={{ left, top }}
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-md font-semibold text-ink">{step.title}</h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close the tour"
              className="-mt-1 -mr-1 grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-control hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div className="mt-1 text-sm text-muted-ink">{step.content}</div>
          <div className="mt-4 flex items-center justify-between">
            <div className="flex items-center gap-1.5" aria-hidden>
              {steps.map((s, i) => (
                <span
                  key={s.title}
                  className={cn(
                    'h-1.5 rounded-full transition-all duration-300',
                    i === index ? 'w-4 bg-accent' : 'w-1.5 bg-control',
                  )}
                />
              ))}
            </div>
            <span className="sr-only">
              Step {index + 1} of {steps.length}
            </span>
            <div className="flex items-center gap-1.5">
              {index > 0 && (
                <Button variant="ghost" size="sm" onClick={back}>
                  <ArrowLeft className="size-3.5" aria-hidden /> Back
                </Button>
              )}
              <Button size="sm" onClick={next} data-tour-primary>
                {last ? 'Let’s go' : 'Next'}
                {!last && <ArrowRight className="size-3.5" aria-hidden />}
              </Button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  )
}
