'use client'

import type { TicketView, TradeReceipt } from '@soba/core'
import { Check, Clock3, Loader2, RotateCcw, Timer, TimerOff, X } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { useConfirmTicket } from '@/lib/queries'
import { cn } from '@/lib/utils'

/**
 * Every money action's states, drawn once (`41-money-flow.md` §1): the rail
 * (Review → Sending → At the app → Done), the review card with its
 * countdown, and the result in its own state. Trades, bets, earn, closes and
 * Ask all use these, so a send looks the same everywhere.
 */

/** Where an action stands. `placed` and `unknown` wait at the app; the last four are where it ends. */
export type MoneyState =
  | 'review'
  | 'sending'
  | 'placed'
  | 'unknown'
  | 'done'
  | 'resting'
  | 'failed'
  | 'expired'

const RAIL_AT: Record<MoneyState, number> = {
  review: 0,
  sending: 1,
  placed: 2,
  unknown: 2,
  done: 3,
  resting: 3,
  failed: 2,
  expired: 0,
}

/** Four steps in a row, the live one pulsing. A failure marks the step where it stopped. */
function MoneyRail({ state, app, className }: { state: MoneyState; app: string; className?: string }) {
  const reduced = useReducedMotion()
  const at = RAIL_AT[state]
  const steps = ['Review', 'Sending', 'Placed', state === 'resting' ? 'Waiting' : 'Done']
  return (
    <ol className={cn('flex items-center gap-1.5', className)} aria-label={`Sending to ${app}`}>
      {steps.map((label, i) => {
        const done = i < at || (i === at && (state === 'done' || state === 'resting'))
        const live = i === at && !done && state !== 'failed' && state !== 'expired'
        const failed = i === at && state === 'failed'
        return (
          <li
            key={label}
            className="flex min-w-0 flex-1 flex-col gap-1.5"
            aria-current={live ? 'step' : undefined}
          >
            <span className="relative h-1 overflow-hidden rounded-full bg-control">
              <motion.span
                className={cn(
                  'absolute inset-y-0 left-0 rounded-full',
                  failed ? 'bg-down' : state === 'unknown' && live ? 'bg-warn' : done ? 'bg-up' : 'bg-ink',
                )}
                initial={false}
                animate={{ width: done || failed ? '100%' : live ? '55%' : '0%' }}
                transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 30 }}
              />
              {live && !reduced ? (
                <motion.span
                  className="absolute inset-y-0 w-1/3 rounded-full bg-white/40"
                  animate={{ left: ['-35%', '100%'] }}
                  transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
                />
              ) : null}
            </span>
            <span
              className={cn(
                'truncate text-2xs',
                failed ? 'text-down' : live || done ? 'text-ink' : 'text-faint',
              )}
            >
              {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Brings a card that just appeared into view: the review and the result never open below the fold. */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const reduced = useReducedMotion()
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })
  }, [reduced])
  return ref
}

/** How each result looks: its mark, its wash and the words that never change. */
const RESULT: Record<
  Exclude<MoneyState, 'review'>,
  { icon: typeof Check; tone: string; mark: string; disc: string; spin?: boolean }
> = {
  sending: { icon: Loader2, tone: 'bg-raised', mark: 'text-ink', disc: 'bg-control', spin: true },
  placed: { icon: Clock3, tone: 'bg-raised', mark: 'text-ink', disc: 'bg-control' },
  unknown: { icon: Loader2, tone: 'bg-warn-soft', mark: 'text-warn', disc: 'bg-warn-soft', spin: true },
  done: { icon: Check, tone: 'bg-up-soft', mark: 'text-up', disc: 'bg-up-soft' },
  resting: {
    icon: Clock3,
    tone: 'bg-raised ring-1 ring-hairline ring-inset',
    mark: 'text-ink',
    disc: 'bg-control',
  },
  failed: { icon: X, tone: 'bg-down-soft', mark: 'text-down', disc: 'bg-down-soft' },
  expired: { icon: TimerOff, tone: 'bg-raised', mark: 'text-muted-ink', disc: 'bg-control' },
}

/**
 * The result of a money action, in its state, with the next step as actions
 * ("View position", "Cancel order", "Try again"). Without a state it reads
 * the receipt: done when it went through, failed when it didn't. `hero` fills
 * a panel (the trade ticket after a send); inline sits under a form.
 */
export function MoneyResult({
  receipt,
  state = receipt.ok ? 'done' : 'failed',
  actions,
  hero = false,
  className,
}: {
  receipt: TradeReceipt
  state?: Exclude<MoneyState, 'review'>
  actions?: ReactNode
  hero?: boolean
  className?: string
}) {
  const reduced = useReducedMotion()
  const ref = useReveal<HTMLDivElement>()
  const look = RESULT[state]
  const Icon = look.icon
  if (hero)
    return (
      <motion.div
        ref={ref}
        role="status"
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
        className={cn('flex flex-col items-center gap-4 px-2 py-6 text-center', className)}
      >
        <motion.span
          initial={reduced ? false : { scale: 0.6 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 18, delay: 0.05 }}
          className={cn('grid size-14 place-items-center rounded-full', look.disc)}
        >
          <Icon className={cn('size-6', look.mark, look.spin && 'animate-spin')} aria-hidden />
        </motion.span>
        <div className="flex flex-col gap-1">
          <p className="text-lg font-semibold text-ink">{receipt.headline}</p>
          {receipt.detail ? <p className="text-sm text-muted-ink">{receipt.detail}</p> : null}
        </div>
        {actions ? <div className="flex w-full flex-col gap-2">{actions}</div> : null}
      </motion.div>
    )
  return (
    <motion.div
      ref={ref}
      role="status"
      initial={reduced ? false : { opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      className={cn('flex items-start gap-3 rounded-lg px-3.5 py-3', look.tone, className)}
    >
      <Icon className={cn('mt-0.5 size-4.5 shrink-0', look.mark, look.spin && 'animate-spin')} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-md font-medium text-ink">{receipt.headline}</p>
        {receipt.detail ? <p className="text-sm text-body">{receipt.detail}</p> : null}
        {actions ? <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </motion.div>
  )
}

/** "Try again" for a failed send. */
export function RetryButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <Button size="sm" variant="secondary" onClick={onClick} className={className}>
      <RotateCcw className="size-3.5" aria-hidden />
      Try again
    </Button>
  )
}

/** One row of a review: what, and its value. */
export interface TicketFact {
  label: string
  value: ReactNode
}

const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * A money action waiting for its confirm. A surface that knows the action
 * draws its own head (the coin, the side) and rows; otherwise the server's
 * read-back, word for word as the lens shows it. One Confirm, coloured by
 * the side, with the countdown draining inside it (it runs once, within two
 * minutes). Nothing is sent until Confirm; while it sends, the button says
 * where to and nothing can be pressed twice.
 */
export function TicketCard({
  ticket,
  onDone,
  onCancel,
  onRecheck,
  head,
  facts,
  note,
  tone,
  confirmLabel = 'Confirm',
  bare = false,
  className,
}: {
  ticket: TicketView
  onDone: (receipt: TradeReceipt) => void
  onCancel?: () => void
  /** Prices it again after the countdown runs out. */
  onRecheck?: () => void
  head?: ReactNode
  facts?: TicketFact[]
  /** What else it does ("Adds to your BTC long"). */
  note?: ReactNode
  /** The side's colour for Confirm. */
  tone?: 'up' | 'down'
  confirmLabel?: string
  /** Inside a panel that is already a card (the trade ticket): no card of its own. */
  bare?: boolean
  className?: string
}) {
  const confirm = useConfirmTicket()
  const ref = useReveal<HTMLDivElement>()
  const [opened] = useState(() => Date.now())
  const [left, setLeft] = useState(() => Math.max(0, ticket.expiresAt - Date.now()))
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(0, ticket.expiresAt - Date.now())), 1_000)
    return () => clearInterval(timer)
  }, [ticket.expiresAt])
  const expired = left === 0
  const sending = confirm.isPending
  const share = Math.min(1, left / Math.max(1, ticket.expiresAt - opened))
  const send = () =>
    confirm.mutate(ticket.id, {
      onSuccess: onDone,
      onError: (err) =>
        onDone({
          ok: false,
          title: ticket.title,
          headline: err instanceof ApiError ? err.message : 'Couldn’t do that',
        }),
    })

  return (
    <div
      ref={ref}
      className={cn(
        'flex flex-col gap-4',
        !bare && 'rounded-xl bg-surface p-4 ring-1 ring-hairline',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {head ?? (
            <>
              <p className="text-xs text-muted-ink">
                {ticket.title} ·{' '}
                <span className={ticket.mode === 'test' ? 'text-practice' : undefined}>
                  {MODE_NAME[ticket.mode]}
                </span>
              </p>
              <p className="mt-1 text-md font-semibold text-ink">{ticket.label}</p>
            </>
          )}
        </div>
        {!sending && !expired ? (
          <span className="num flex shrink-0 items-center gap-1 text-xs text-faint">
            <span className="sr-only">Time left to confirm: </span>
            <Timer className="size-3.5" aria-hidden />
            {clock(left)}
          </span>
        ) : null}
      </div>

      <AnimatePresence initial={false}>
        {sending ? (
          <motion.div key="rail" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
            <MoneyRail state="sending" app={ticket.title} />
          </motion.div>
        ) : null}
      </AnimatePresence>

      {facts ? (
        <dl className="divide-y divide-hairline rounded-lg bg-raised px-3.5">
          {facts.map((f) => (
            <div key={f.label} className="flex items-center justify-between gap-4 py-2.5 text-sm">
              <dt className="text-muted-ink">{f.label}</dt>
              <dd className="num text-right font-medium text-ink">{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <ul className="flex flex-col gap-1 rounded-lg bg-raised px-3.5 py-3">
          {ticket.readBack.map((line) => (
            <li key={line} className="num text-sm text-body">
              {line}
            </li>
          ))}
        </ul>
      )}
      {note ? <div className="-mt-1 text-sm text-muted-ink">{note}</div> : null}

      {expired && !sending ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-ink">Prices moved. Check it again.</p>
          <div className="flex gap-2">
            {onCancel ? (
              <Button variant="ghost" onClick={onCancel}>
                Cancel
              </Button>
            ) : null}
            {onRecheck ? (
              <Button className="flex-1" onClick={onRecheck}>
                Check again
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          {onCancel && !sending ? (
            <Button variant="ghost" className="h-11" onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
          <button
            type="button"
            disabled={sending}
            onClick={send}
            className={cn(
              'relative flex h-11 flex-1 items-center justify-center gap-2 overflow-hidden rounded-md text-base font-semibold transition-[filter] hover:brightness-110 disabled:cursor-wait',
              tone === 'up'
                ? 'bg-up text-on-up'
                : tone === 'down'
                  ? 'bg-down text-on-down'
                  : 'bg-accent text-on-accent',
            )}
          >
            {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {sending ? `Sending to ${ticket.title}…` : confirmLabel}
            {sending ? null : (
              <span
                aria-hidden
                className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-black/30 transition-transform duration-1000 ease-linear"
                style={{ transform: `scaleX(${share})` }}
              />
            )}
          </button>
        </div>
      )}
    </div>
  )
}
