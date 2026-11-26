'use client'

import type { TicketView, TradeReceipt } from '@soba/core'
import { Check, CircleCheck, CircleX, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { useConfirmTicket } from '@/lib/queries'
import { cn } from '@/lib/utils'

/**
 * A trade waiting for its confirm: the exact read-back the lens shows, a
 * countdown (it runs once, within two minutes), and Confirm. Nothing has been
 * sent until Confirm is pressed.
 */
export function TicketCard({
  ticket,
  onDone,
  onCancel,
  className,
}: {
  ticket: TicketView
  onDone: (receipt: TradeReceipt) => void
  onCancel?: () => void
  className?: string
}) {
  const confirm = useConfirmTicket()
  const [left, setLeft] = useState(() => Math.max(0, ticket.expiresAt - Date.now()))
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(0, ticket.expiresAt - Date.now())), 1_000)
    return () => clearInterval(timer)
  }, [ticket.expiresAt])
  const expired = left === 0
  return (
    <div className={cn('glow-ring rounded-lg bg-surface p-4', className)}>
      <p className="text-xs text-muted-ink">
        {ticket.title} · {MODE_NAME[ticket.mode]}
      </p>
      <p className="mt-1 text-base font-semibold text-ink">{ticket.label}</p>
      <ul className="mt-1.5 flex flex-col gap-0.5">
        {ticket.readBack.map((line) => (
          <li key={line} className="num text-sm text-body">
            {line}
          </li>
        ))}
      </ul>
      <div className="mt-3.5 flex items-center gap-2">
        <Button
          size="sm"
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
          Confirm
        </Button>
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel} disabled={confirm.isPending}>
            Cancel
          </Button>
        )}
        <span className="num ml-auto text-xs text-faint">
          {expired ? 'Expired: check it again' : `${Math.ceil(left / 1000)} s`}
        </span>
      </div>
    </div>
  )
}

/** What came back from the venue: done or not, in its own words. */
export function ReceiptLine({ receipt, className }: { receipt: TradeReceipt; className?: string }) {
  const Icon = receipt.ok ? CircleCheck : CircleX
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2.5 rounded-md px-3 py-2.5',
        receipt.ok ? 'bg-up-soft' : 'bg-down-soft',
        className,
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', receipt.ok ? 'text-up' : 'text-down')} aria-hidden />
      <div className="min-w-0">
        <p className="text-md font-medium text-ink">{receipt.headline}</p>
        {receipt.detail && <p className="text-sm text-body">{receipt.detail}</p>}
      </div>
    </div>
  )
}
