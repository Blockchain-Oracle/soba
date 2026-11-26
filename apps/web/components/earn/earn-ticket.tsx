'use client'

import type { EarnAction, EarnProduct, TicketView, TradeReceipt } from '@soba/core'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { ReceiptLine, TicketCard } from '@/components/kit/ticket-card'
import { AmountField } from '@/components/trade/trade-ticket'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { usePrepareTrade } from '@/lib/queries'
import { keys } from '@/lib/query-keys'
import { actionLabel, decimalsFor, floorTo } from './earn-format'

const decimal = (v: string) => /^\d*\.?\d*$/.test(v)

/**
 * A move Sōba sends: with its key on the app (HLP, exchange savings) or
 * through the wallet's own connection (Tonstakers, Aave, Lido), where the
 * person approves it in their wallet. Amount, then the read-back and Confirm,
 * like every trade.
 */
export function EarnTicket({ product, action }: { product: EarnProduct; action: EarnAction }) {
  const prepare = usePrepareTrade()
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('')
  const [ticket, setTicket] = useState<TicketView | null>(null)
  const [receipt, setReceipt] = useState<TradeReceipt | null>(null)
  const places = decimalsFor(product.asset)
  const max = action === 'deposit' ? (product.available ?? 0) : (product.position?.amount ?? 0)
  const value = Number(amount) || 0
  const all = action === 'withdraw' && value > 0 && value >= floorTo(max, places)
  const faucet = action === 'faucet'

  function review() {
    setReceipt(null)
    prepare.mutate(
      {
        kind: 'earn',
        connectionId: product.connectionId,
        product: product.key,
        action,
        amount: faucet ? 100 : value,
        ...(all ? { all: true } : {}),
      },
      {
        onSuccess: (r) => ('ticket' in r ? setTicket(r.ticket) : setReceipt(r.receipt)),
        onError: (err) =>
          setReceipt({
            ok: false,
            title: product.name,
            headline: err instanceof ApiError ? err.message : 'Couldn’t check that',
          }),
      },
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {!faucet && (
        <AmountField
          id="earn-amount"
          label={action === 'deposit' ? 'Amount' : 'Take out'}
          value={amount}
          onChange={(v) => decimal(v) && setAmount(v)}
          unit={product.asset}
          hint={
            <button
              type="button"
              onClick={() => setAmount(String(floorTo(max, places)))}
              className="font-medium text-accent-ink hover:underline"
            >
              {action === 'deposit' ? 'Max' : 'All'}{' '}
              {floorTo(max, places).toLocaleString('en-US', { maximumFractionDigits: places })}
            </button>
          }
        />
      )}
      {ticket ? (
        <TicketCard
          ticket={ticket}
          onCancel={() => setTicket(null)}
          onDone={(r) => {
            setTicket(null)
            setReceipt(r)
            void queryClient.invalidateQueries({ queryKey: ['earn'] })
            void queryClient.invalidateQueries({ queryKey: keys.portfolio('me') })
          }}
        />
      ) : (
        <Button
          size="lg"
          className="w-full"
          disabled={prepare.isPending || (!faucet && (value <= 0 || value > max * 1.000001))}
          onClick={review}
        >
          {prepare.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {faucet
            ? 'Get 100 test USDC'
            : `${actionLabel(product, action)} ${value > 0 ? `${amount} ${product.asset}` : ''}`}
        </Button>
      )}
      {receipt && <ReceiptLine receipt={receipt} />}
      {product.signer === 'wallet' && !receipt && (
        <p className="text-xs text-faint">
          Your wallet asks you to approve it
          {action === 'deposit' && product.kind === 'lend'
            ? ' (twice the first time: the approval, then the supply)'
            : ''}
          .
        </p>
      )}
    </div>
  )
}
