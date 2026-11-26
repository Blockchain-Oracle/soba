'use client'

import type { PortfolioConnection, TicketView, TradeReceipt, VenueOrder } from '@soba/core'
import { Loader2, X } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { cents } from '@/components/bets/bet-format'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { ago, marketPrice } from '@/lib/format'
import { usePrepareTrade } from '@/lib/queries'
import { betRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { AssetIcon, VenueLogo } from './asset-icon'
import { ReceiptLine, TicketCard } from './ticket-card'

const KIND: Record<VenueOrder['kind'], string> = {
  limit: 'Limit',
  stop: 'Stop',
  target: 'Target',
  twap: 'TWAP',
}

/**
 * Orders waiting at the venue: what, which way, at what price, how much; each
 * with Cancel (read back, then confirmed, like every trade). The same rows on
 * the trade page, Overview and the account's detail.
 */
export function OrderList({
  orders,
  connections,
  readOnly = false,
  className,
}: {
  orders: VenueOrder[]
  connections: PortfolioConnection[]
  readOnly?: boolean
  className?: string
}) {
  const prepare = usePrepareTrade()
  const [ticket, setTicket] = useState<{ orderId: string; view: TicketView } | null>(null)
  const [receipt, setReceipt] = useState<TradeReceipt | null>(null)
  const canCancel = (o: VenueOrder) => {
    const can = connections.find((c) => c.connectionId === o.connectionId)?.capabilities.can ?? []
    // A bet waiting at Polymarket cancels with the trading key, unless the owner placed it there.
    return !readOnly && (o.bet ? can.includes('bet') && o.cancellable !== false : can.includes('manage'))
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <ul className="flex flex-col">
        {orders.map((o) => {
          const at = o.triggerPrice ?? o.price
          return (
            <li
              key={`${o.connectionId}:${o.orderId}`}
              className="border-b border-hairline py-2.5 last:border-b-0"
            >
              <div className="flex items-center gap-3">
                {o.bet ? <VenueLogo venue={o.venue} size="sm" /> : <AssetIcon symbol={o.symbol} size="sm" />}
                {o.bet ? (
                  <div className="min-w-0 flex-1">
                    <p className="text-md font-medium text-ink">
                      Limit <span className={o.side === 'buy' ? 'text-up' : 'text-down'}>{o.side}</span>{' '}
                      {o.bet.outcome}
                    </p>
                    {o.bet.slug ? (
                      <Link
                        href={betRoute(o.bet.slug, o.bet.tokenId)}
                        className="block truncate text-sm text-body hover:text-accent-ink"
                      >
                        {o.bet.question}
                      </Link>
                    ) : (
                      <p className="truncate text-sm text-body">{o.bet.question}</p>
                    )}
                    <p className="num text-xs text-muted-ink">
                      {o.size.toLocaleString('en-US', { maximumFractionDigits: 2 })} shares
                      {o.price !== null ? ` at ${cents(o.price)}` : ''} · {ago(o.placedAt)}
                      {o.cancellable === false && ' · placed on Polymarket'}
                    </p>
                  </div>
                ) : (
                  <div className="min-w-0 flex-1">
                    <p className="text-md font-medium text-ink">
                      {KIND[o.kind]}{' '}
                      <span className={o.side === 'buy' ? 'text-up' : 'text-down'}>{o.side}</span> {o.symbol}
                      {o.reduceOnly && (
                        <span className="ml-1.5 text-xs font-normal text-muted-ink">reduce only</span>
                      )}
                    </p>
                    <p className="num text-xs text-muted-ink">
                      {o.kind === 'twap'
                        ? `${o.filled?.toLocaleString('en-US', { maximumFractionDigits: 6 }) ?? 0} done · ${o.size.toLocaleString('en-US', { maximumFractionDigits: 6 })} left · ${o.minutes} min`
                        : `${o.size > 0 ? o.size.toLocaleString('en-US', { maximumFractionDigits: 6 }) : 'Whole position'}${at ? ` at ${marketPrice(at)}` : ''}`}{' '}
                      · {ago(o.placedAt)}
                    </p>
                  </div>
                )}
                {canCancel(o) && ticket?.orderId !== o.orderId && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={prepare.isPending}
                    aria-label={`Cancel ${KIND[o.kind].toLowerCase()} ${o.side} ${o.symbol}`}
                    onClick={() => {
                      setReceipt(null)
                      prepare.mutate(
                        { kind: 'cancel', connectionId: o.connectionId, orderId: o.orderId },
                        {
                          onSuccess: (r) =>
                            'ticket' in r
                              ? setTicket({ orderId: o.orderId, view: r.ticket })
                              : setReceipt(r.receipt),
                          onError: (err) =>
                            setReceipt({
                              ok: false,
                              title: '',
                              headline: err instanceof ApiError ? err.message : 'Couldn’t check that',
                            }),
                        },
                      )
                    }}
                  >
                    {prepare.isPending &&
                    prepare.variables?.kind === 'cancel' &&
                    prepare.variables.orderId === o.orderId ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden />
                    ) : (
                      <X className="size-3.5" aria-hidden />
                    )}
                    Cancel
                  </Button>
                )}
              </div>
              {ticket?.orderId === o.orderId && (
                <TicketCard
                  className="mt-2"
                  ticket={ticket.view}
                  onCancel={() => setTicket(null)}
                  onDone={(r) => {
                    setTicket(null)
                    setReceipt(r)
                  }}
                />
              )}
            </li>
          )
        })}
      </ul>
      {receipt && <ReceiptLine receipt={receipt} />}
    </div>
  )
}
