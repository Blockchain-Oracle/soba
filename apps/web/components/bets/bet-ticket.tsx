'use client'

import type { BetEvent, BetMarket, PortfolioConnection, TicketView, TradeReceipt } from '@soba/core'
import { Loader2, Minus, Plus, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { VenueLogo } from '@/components/kit/asset-icon'
import { ReceiptLine, TicketCard } from '@/components/kit/ticket-card'
import { AmountField } from '@/components/trade/trade-ticket'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ResponsiveSheet } from '@/components/ui/responsive-sheet'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { ApiError } from '@/lib/api'
import { money } from '@/lib/format'
import { useMe, usePrepareTrade } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { shortAddress } from '@/lib/venues'
import { BetDeposit } from './bet-deposit'
import { buyPrice, cents, marketName } from './bet-format'

/** Quick adds to the amount, as Polymarket's ticket offers them. */
const ADD_CHIPS = [1, 5, 10, 100] as const

const whole = (v: string) => /^\d{0,5}$/.test(v)

/** Why this ticket can't send, in two lines and one way out, or null when it can. */
function blocker(
  conns: PortfolioConnection[],
  viewing: 'live' | 'test',
): { lines: [string, string]; href: string; action: string } | null {
  if (viewing === 'test')
    return {
      lines: ['Bets run on Mainnet', 'Switch to Mainnet at the top to bet'],
      href: ROUTES.apps,
      action: 'Open Apps',
    }
  if (!conns.length)
    return {
      lines: ['Connect Polymarket to bet', 'Your own account, from your wallet'],
      href: ROUTES.apps,
      action: 'Connect Polymarket',
    }
  const off = conns.find((c) => !c.capabilities.can.includes('bet'))
  if (!conns.some((c) => c.capabilities.can.includes('bet')))
    return {
      lines: ['Trading is off for Polymarket', off?.capabilities.off ?? 'Approve Sōba’s trading key in Apps'],
      href: ROUTES.apps,
      action: 'Open Apps',
    }
  return null
}

/**
 * The bet ticket (Polymarket's: an outcome pair, Market or Limit, an amount
 * with quick adds, what it would win). Review asks the server to price it
 * from the order book; the read-back and Confirm are the TicketCard every
 * Sōba trade uses, so nothing is sent until Confirm.
 */
export function BetTicket({
  event,
  market,
  tokenId,
  onPick,
  connections,
  className,
}: {
  event: BetEvent
  market: BetMarket
  tokenId: string
  onPick: (tokenId: string) => void
  /** The Polymarket logins in view. */
  connections: PortfolioConnection[]
  className?: string
}) {
  const me = useMe()
  const prepare = usePrepareTrade()
  const tradable = connections.filter((c) => c.capabilities.can.includes('bet'))
  const [connectionId, setConnectionId] = useState<string | null>(null)
  const conn = tradable.find((c) => c.connectionId === connectionId) ?? tradable[0] ?? connections[0] ?? null
  const [type, setType] = useState<'market' | 'limit'>('market')
  const [amount, setAmount] = useState('10')
  const outcome = market.outcomes.find((o) => o.tokenId === tokenId) ?? market.outcomes[0]!
  const price = buyPrice(outcome)
  const [limit, setLimit] = useState(() => String(Math.round(price * 100)))
  const [ticket, setTicket] = useState<TicketView | null>(null)
  const [receipt, setReceipt] = useState<TradeReceipt | null>(null)
  const [funding, setFunding] = useState(false)

  // A new outcome or market starts the limit at its own price, and clears an old read-back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the outcome changes
  useEffect(() => {
    setLimit(String(Number((buyPrice(outcome) * 100).toFixed(market.tick < 0.01 ? 1 : 0))))
    setTicket(null)
  }, [outcome.tokenId])

  const usd = Number(amount) || 0
  const limitPrice = Number(limit) / 100
  const at = type === 'limit' ? limitPrice : price
  const shares = at > 0 ? Math.floor((usd / at) * 100) / 100 : 0
  const stop = blocker(connections, me.data?.viewMode ?? 'live')
  const closed = !market.acceptingOrders
  const step = market.tick * 100

  function review() {
    if (!conn || !usd) return
    setReceipt(null)
    prepare.mutate(
      {
        kind: 'placeBet',
        connectionId: conn.connectionId,
        slug: event.slug,
        tokenId: outcome.tokenId,
        usd,
        ...(type === 'limit' ? { limitPrice: Math.round(limitPrice * 1000) / 1000 } : {}),
      },
      {
        onSuccess: (r) => ('ticket' in r ? setTicket(r.ticket) : setReceipt(r.receipt)),
        onError: (err) =>
          setReceipt({
            ok: false,
            title: 'Polymarket',
            headline: err instanceof ApiError ? err.message : 'Couldn’t check that',
          }),
      },
    )
  }

  return (
    <Card className={cn('flex flex-col gap-4', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-md leading-snug font-semibold text-ink">{marketName(event, market)}</p>
        {conn && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-ink">
            <VenueLogo venue="polymarket" size="xs" />
            {tradable.length > 1 ? (
              <select
                aria-label="Bet from"
                value={conn.connectionId}
                onChange={(e) => setConnectionId(e.target.value)}
                className="rounded-xs bg-transparent font-medium text-body outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {tradable.map((c) => (
                  <option key={c.connectionId} value={c.connectionId}>
                    Polymarket · {shortAddress(c.accountRef)}
                  </option>
                ))}
              </select>
            ) : (
              MODE_NAME[conn.mode]
            )}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Outcome">
        {market.outcomes.slice(0, 2).map((o, i) => {
          const on = o.tokenId === outcome.tokenId
          return (
            // biome-ignore lint/a11y/useSemanticElements: a pair of big price buttons, not radio dots
            <button
              key={o.tokenId}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(o.tokenId)}
              className={cn(
                'num flex h-12 min-w-0 items-center justify-center gap-1.5 rounded-md px-3 text-md font-semibold transition-colors',
                on
                  ? i === 0
                    ? 'bg-up text-surface'
                    : 'bg-down text-surface'
                  : 'bg-raised text-body ring-1 ring-hairline ring-inset hover:bg-control',
              )}
            >
              <span className="truncate">{o.name}</span>
              <span className="shrink-0 opacity-85">{cents(buyPrice(o))}</span>
            </button>
          )
        })}
      </div>

      <SegmentedControl
        size="sm"
        equalWidth
        label="Order type"
        value={type}
        onChange={(v) => setType(v as 'market' | 'limit')}
        options={[
          { value: 'market', label: 'Market' },
          { value: 'limit', label: 'Limit' },
        ]}
        className="w-full"
      />

      <div className="flex flex-col gap-2">
        <AmountField
          id="bet-amount"
          label="Amount"
          value={amount}
          onChange={(v) => whole(v) && setAmount(v)}
          unit="USD"
          hint={
            conn ? (
              <button
                type="button"
                onClick={() => setFunding(true)}
                className="flex items-center gap-1 font-medium text-accent-ink hover:underline"
              >
                <Wallet className="size-3.5" aria-hidden /> Add money
              </button>
            ) : undefined
          }
        />
        <div className="grid grid-cols-4 gap-1.5">
          {ADD_CHIPS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setAmount(String(Math.min(99_999, usd + n)))}
              className="num h-8 rounded-md bg-raised text-sm font-medium text-body ring-1 ring-hairline ring-inset hover:bg-control"
            >
              +${n}
            </button>
          ))}
        </div>
      </div>

      {type === 'limit' && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-raised px-3.5 py-2.5 ring-1 ring-hairline ring-inset">
          <label htmlFor="bet-limit" className="text-xs text-muted-ink">
            Limit price
          </label>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              icon
              aria-label="Lower the price"
              onClick={() => setLimit(String(Math.max(step, Number((Number(limit) - step).toFixed(1)))))}
            >
              <Minus className="size-4" aria-hidden />
            </Button>
            <input
              id="bet-limit"
              value={limit}
              onChange={(e) => /^\d{0,2}(\.\d?)?$/.test(e.target.value) && setLimit(e.target.value)}
              inputMode="decimal"
              className="num w-14 bg-transparent text-center text-lg font-medium text-ink outline-none"
            />
            <span className="text-sm text-muted-ink">¢</span>
            <Button
              size="sm"
              variant="ghost"
              icon
              aria-label="Raise the price"
              onClick={() =>
                setLimit(String(Math.min(100 - step, Number((Number(limit) + step).toFixed(1)))))
              }
            >
              <Plus className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      )}

      <dl className="num flex flex-col gap-1.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-ink">{type === 'limit' ? 'Waits to buy at' : 'Price now'}</dt>
          <dd className="text-body">{at > 0 ? cents(at) : '—'}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-ink">Shares</dt>
          <dd className="text-body">
            {type === 'market' && '~'}
            {shares.toLocaleString('en-US', { maximumFractionDigits: 2 })}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-ink">To win if {outcome.name}</dt>
          <dd className="text-base font-semibold text-up">{money(shares)}</dd>
        </div>
      </dl>

      {ticket ? (
        <TicketCard
          ticket={ticket}
          onCancel={() => setTicket(null)}
          onDone={(r) => {
            setTicket(null)
            setReceipt(r)
          }}
        />
      ) : stop ? (
        <div className="flex flex-col gap-2 rounded-md bg-raised p-3.5 text-sm">
          <p className="font-medium text-ink">{stop.lines[0]}</p>
          <p className="text-muted-ink">{stop.lines[1]}</p>
          <Link href={stop.href} className="self-start font-medium text-accent-ink hover:underline">
            {stop.action}
          </Link>
        </div>
      ) : (
        <Button
          size="lg"
          className="w-full"
          disabled={
            !usd || closed || prepare.isPending || (type === 'limit' && !(limitPrice > 0 && limitPrice < 1))
          }
          onClick={review}
        >
          {prepare.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {closed ? 'Paused by Polymarket' : `Bet $${usd || 0} on ${outcome.name}`}
        </Button>
      )}
      {receipt && <ReceiptLine receipt={receipt} />}
      <p className="text-xs text-faint">
        A share pays $1 if {outcome.name} happens, $0 if not. You review the exact price before it’s sent.
      </p>

      {conn && (
        <ResponsiveSheet
          open={funding}
          onOpenChange={setFunding}
          title="Add money to Polymarket"
          description="Send from any wallet or exchange"
          icon={<VenueLogo venue="polymarket" size="md" />}
        >
          <BetDeposit connectionId={conn.connectionId} />
        </ResponsiveSheet>
      )}
    </Card>
  )
}
