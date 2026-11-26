'use client'

import type { GlassView, TicketView, TradeReceipt } from '@soba/core'
import { modeLabel } from '@soba/glass-format'
import { ArrowLeft, ArrowRight, ArrowUpDown, Check, ExternalLink, Loader2, Smartphone, X } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import Link from 'next/link'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { Lens } from '@/components/lens/lens'
import { Button, buttonClasses } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { splitSummary } from '@/lib/format'
import { useActivity, useConfirmTicket } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { amountSize, iconOf, qty, readAmount, showAmount } from './coins'

/**
 * The pieces every form on the swap card shares: the two wells with the flip
 * on their seam, the amount boxes, the one main button, the lens read-back,
 * and the receipt (for a wallet, a wait for its answer first).
 */

export const EASE = [0.16, 1, 0.3, 1] as const

export const chip =
  'num rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-accent-ink shadow-xs ring-1 ring-hairline transition-colors hover:bg-accent-soft disabled:pointer-events-none disabled:opacity-40'
export const pill =
  'flex shrink-0 items-center gap-2 rounded-full bg-surface py-1.5 pr-3 pl-1.5 text-md font-semibold text-ink shadow-sm'

export interface Leg {
  amount: number
  symbol: string
  /** Where it is or goes, shown instead of the coin's icon ("Perps", "To 0xAb…01"). */
  place?: string
}

export type Stage =
  | { kind: 'form' }
  | { kind: 'review'; ticket: TicketView; pay: Leg; get: Leg; what: Job }
  | { kind: 'done'; receipt: TradeReceipt; pay: Leg; get: Leg; what: Job; at: number }

export type Job = 'swap' | 'move' | 'send'

/** One side of a swap or move: what it is, its balance, the amount, and the dollars under it. */
export function Well({
  label,
  aside,
  footer,
  children,
}: {
  label: string
  aside?: ReactNode
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="rounded-xl bg-raised px-4 pt-3 pb-3.5 ring-1 ring-hairline ring-inset transition-shadow focus-within:ring-2 focus-within:ring-accent/40">
      <div className="flex min-h-6 items-center justify-between gap-3 text-sm text-muted-ink">
        <span className="shrink-0">{label}</span>
        {aside}
      </div>
      <div className="mt-1 flex h-12 items-center gap-3">{children}</div>
      <div className="num h-5 truncate text-sm text-muted-ink">{footer}</div>
    </div>
  )
}

export function Balance({
  text,
  onHalf,
  onMax,
}: {
  text: ReactNode
  onHalf?: () => void
  onMax?: () => void
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="num truncate">{text}</span>
      {onHalf && (
        <button type="button" onClick={onHalf} className={chip}>
          Half
        </button>
      )}
      {onMax && (
        <button type="button" onClick={onMax} className={chip}>
          Max
        </button>
      )}
    </span>
  )
}

export function AmountInput({
  value,
  onChange,
  label,
  prefix,
  decimals,
}: {
  value: string
  onChange: (raw: string) => void
  label: string
  prefix?: string
  decimals?: number
}) {
  const shown = showAmount(value)
  const size = amountSize(`${prefix ?? ''}${shown || '0'}`)
  return (
    <label className="flex min-w-0 flex-1 items-center">
      {prefix && (
        <span className={cn('num font-semibold', value ? 'text-ink' : 'text-faint', size)}>{prefix}</span>
      )}
      <input
        value={shown}
        onChange={(e) => {
          const raw = readAmount(e.target.value, decimals)
          if (raw !== null) onChange(raw)
        }}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        aria-label={label}
        className={cn(
          'num w-full min-w-0 bg-transparent font-semibold tracking-[-0.02em] text-ink caret-accent outline-none placeholder:text-faint',
          size,
        )}
      />
    </label>
  )
}

export function AmountOut({
  text,
  label,
  empty = '0',
}: {
  text: string | null
  label: string
  empty?: string
}) {
  return (
    <output
      aria-label={label}
      className={cn(
        'num min-w-0 flex-1 truncate font-semibold tracking-[-0.02em]',
        amountSize(text ?? empty),
        text === null ? 'text-faint' : 'text-ink',
      )}
    >
      {text ?? empty}
    </output>
  )
}

/** The round button on the seam between the two wells; it turns half a turn per flip. */
export function Flip({ onClick, label, turns }: { onClick: () => void; label: string; turns: number }) {
  const reduced = useReducedMotion()
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-center">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className="pointer-events-auto grid size-10 place-items-center rounded-full bg-surface text-body shadow-md ring-4 ring-surface transition-colors hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <motion.span
          animate={{ rotate: turns * 180 }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 22 }}
        >
          <ArrowUpDown className="size-4" aria-hidden />
        </motion.span>
      </button>
    </div>
  )
}

/** What the main button says: the next thing to do, or why not yet. */
export function submitLabel(checks: [boolean, string][], ready: string): { label: string; ready: boolean } {
  const failed = checks.find(([bad]) => bad)
  return failed ? { label: failed[1], ready: false } : { label: ready, ready: true }
}

export function SubmitButton({
  label,
  ready,
  pending,
  onClick,
}: {
  label: string
  ready: boolean
  pending: boolean
  onClick: () => void
}) {
  const reduced = useReducedMotion()
  return (
    <Button size="lg" className="w-full text-md font-semibold" disabled={!ready || pending} onClick={onClick}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={label}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: reduced ? 0 : 0.12, ease: EASE }}
          className="truncate"
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </Button>
  )
}

export function Refusal({ receipt }: { receipt: TradeReceipt }) {
  return (
    <div role="status" className="flex items-start gap-2.5 rounded-lg bg-down-soft px-3.5 py-2.5">
      <X className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />
      <div className="min-w-0 text-sm">
        <p className="font-medium text-ink">{receipt.headline}</p>
        {receipt.detail && <p className="text-body">{receipt.detail}</p>}
      </div>
    </div>
  )
}

/** Why the card can't do this here, in its two plain lines, where the form would be. */
export function OffNote({ lines }: { lines: string[] }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl bg-raised px-5 py-8 text-center ring-1 ring-hairline ring-inset">
      <p className="text-md font-semibold text-ink">{lines[0]}</p>
      {lines[1] && <p className="text-sm text-muted-ink">{lines[1]}</p>}
    </div>
  )
}

/** Two tiles, what goes and what comes (the success shot's pair), with an arrow between. */
export function Legs({ pay, get, estimate }: { pay: Leg; get: Leg; estimate: boolean }) {
  const tile = (leg: Leg, approx: boolean) => (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-lg bg-raised px-2 py-3 ring-1 ring-hairline ring-inset">
      {leg.place ? (
        <span className="flex h-7 max-w-full items-center truncate text-xs font-medium text-muted-ink">
          {leg.place}
        </span>
      ) : (
        <AssetIcon symbol={iconOf(leg.symbol)} size="md" />
      )}
      <span className="num max-w-full truncate text-md font-semibold text-ink">
        {approx && '≈'}
        {`${qty(leg.amount)} ${leg.symbol}`}
      </span>
    </div>
  )
  return (
    <div className="flex items-center gap-2">
      {tile(pay, false)}
      <ArrowRight className="size-4 shrink-0 text-faint" aria-hidden />
      {tile(get, estimate)}
    </div>
  )
}

/** The read-back as the lens draws it: the card's header ("Hyperliquid · TEST"), then the lines. */
function lensOf(ticket: TicketView): GlassView {
  return {
    headerLeft: [ticket.title, modeLabel(ticket.mode)].filter(Boolean).join(' · '),
    headerRight: 'confirm',
    body: ticket.readBack.slice(0, 4).map((text, i) => ({ text, tone: i === 0 ? 'bright' : 'normal' })),
    hint: 'tap: confirm · double-tap: cancel',
    freshness: 'live',
  }
}

const VERB: Record<Job, string> = { swap: 'swap', move: 'move', send: 'send' }

export function Review({
  stage,
  onBack,
  onDone,
}: {
  stage: Extract<Stage, { kind: 'review' }>
  onBack: () => void
  onDone: (receipt: TradeReceipt) => void
}) {
  const confirm = useConfirmTicket()
  const { ticket } = stage
  const [left, setLeft] = useState(() => Math.max(0, ticket.expiresAt - Date.now()))
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(0, ticket.expiresAt - Date.now())), 1_000)
    return () => clearInterval(timer)
  }, [ticket.expiresAt])
  const expired = left === 0
  const seconds = Math.ceil(left / 1000)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={confirm.isPending}
          className="-ml-1 flex items-center gap-1.5 rounded-sm px-1 py-0.5 text-md font-semibold text-ink transition-colors hover:text-accent-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Review {VERB[stage.what]}
        </button>
        <span
          className={cn(
            'num rounded-full px-2.5 py-1 text-xs font-medium',
            expired ? 'bg-down-soft text-down' : 'bg-control text-muted-ink',
          )}
        >
          {expired ? 'Expired' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}
        </span>
      </div>

      <Lens
        view={lensOf(ticket)}
        label={<span className="text-xs text-muted-ink">What your glasses read back before the tap</span>}
      />

      <Legs pay={stage.pay} get={stage.get} estimate={stage.what === 'swap'} />

      <Button
        size="lg"
        className="w-full text-md font-semibold"
        disabled={expired || confirm.isPending}
        onClick={() =>
          confirm.mutate(ticket.id, {
            onSuccess: onDone,
            onError: (err) =>
              onDone({
                ok: false,
                title: ticket.title,
                headline: err instanceof ApiError ? err.message : 'Couldn’t do that',
              }),
          })
        }
      >
        {confirm.isPending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Check className="size-4" aria-hidden />
        )}
        {expired ? 'Expired: go back and check again' : `Confirm ${VERB[stage.what]}`}
      </Button>
    </div>
  )
}

/**
 * A wallet asked for its approval: the receipt waits on the phone. When the
 * wallet answers, the swap or send lands in Activity (the live socket
 * refreshes it), and this reads the answer from there.
 */
function useWalletAnswer(connectionId: string | null, since: number) {
  const activity = useActivity('swaps', 10)
  return useMemo(() => {
    if (!connectionId) return null
    const rows = activity.data?.pages.flatMap((p) => p.activity) ?? []
    return (
      rows.find(
        (r) =>
          r.connectionId === connectionId &&
          Date.parse(r.createdAt) >= since - 1_000 &&
          r.kind !== 'transfer',
      ) ?? null
    )
  }, [activity.data, connectionId, since])
}

export function Done({
  stage,
  wallet,
  onAgain,
}: {
  stage: Extract<Stage, { kind: 'done' }>
  /** The wallet's connection when the answer comes from the wallet app. */
  wallet: { connectionId: string; name: string } | null
  onAgain: () => void
}) {
  const reduced = useReducedMotion()
  const answer = useWalletAnswer(wallet && stage.receipt.ok ? wallet.connectionId : null, stage.at)
  const waiting = Boolean(wallet && stage.receipt.ok && !answer)
  const ok = answer ? answer.status === 'done' : stage.receipt.ok
  const [headline, tail] = answer
    ? splitSummary(answer.summary)
    : [stage.receipt.headline, stage.receipt.detail ?? null]
  const url = typeof answer?.detail?.url === 'string' ? answer.detail.url : null
  const title = waiting
    ? `Approve in ${wallet?.name}`
    : ok
      ? stage.what === 'swap'
        ? 'Swap done'
        : stage.what === 'send'
          ? 'Sent'
          : 'Moved'
      : 'Didn’t go through'

  return (
    <div className="flex flex-col items-center gap-4 pt-2 text-center">
      <motion.span
        key={waiting ? 'wait' : ok ? 'ok' : 'no'}
        initial={reduced ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 18 }}
        className={cn(
          'grid size-16 place-items-center rounded-full ring-8',
          waiting
            ? 'bg-accent-soft text-accent-ink ring-accent-soft/50'
            : ok
              ? 'accent-fill ring-accent-soft'
              : 'bg-down text-on-down ring-down-soft',
        )}
      >
        {waiting ? (
          <Smartphone className={cn('size-7', !reduced && 'animate-pulse')} aria-hidden />
        ) : ok ? (
          <Check className="size-7" aria-hidden />
        ) : (
          <X className="size-7" aria-hidden />
        )}
      </motion.span>
      <div role="status" aria-live="polite" className="flex flex-col gap-1">
        <p className="text-xl font-semibold tracking-[-0.01em] text-ink">{title}</p>
        <p className="num text-sm text-body">{waiting ? 'Open the app on your phone' : headline}</p>
        {(waiting ? stage.receipt.detail : tail) && (
          <p className="num text-sm text-muted-ink">{waiting ? stage.receipt.detail : tail}</p>
        )}
      </div>
      {!waiting && ok && <Legs pay={stage.pay} get={stage.get} estimate={stage.what === 'swap'} />}
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1 text-sm font-medium text-accent-ink hover:underline"
        >
          View on the explorer
          <ExternalLink className="size-3.5" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
      <div className="grid w-full grid-cols-2 gap-2">
        <Link href={`${ROUTES.activity}?kind=swaps`} className={buttonClasses('secondary', 'lg', 'text-md')}>
          Activity
        </Link>
        <Button size="lg" className="text-md font-semibold" onClick={onAgain}>
          {waiting
            ? 'New one'
            : ok
              ? stage.what === 'move'
                ? 'Done'
                : `${VERB[stage.what][0]?.toUpperCase()}${VERB[stage.what].slice(1)} again`
              : 'Try again'}
        </Button>
      </div>
    </div>
  )
}
