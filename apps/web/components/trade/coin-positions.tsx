'use client'

import type { PortfolioConnection, Position, VenueOrder } from '@soba/core'
import { VENUES } from '@soba/core'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AssetIcon } from '@/components/kit/asset-icon'
import { Money } from '@/components/kit/money'
import { OrderList } from '@/components/kit/order-list'
import { TradeActions } from '@/components/kit/trade-actions'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { compactQty, marketPrice, signedPercent } from '@/lib/format'
import { cn } from '@/lib/utils'

function PositionRow({ conn, p }: { conn: PortfolioConnection; p: Position }) {
  const [open, setOpen] = useState(false)
  const facts: [string, string][] = [
    ['Size', `${compactQty(p.size)} ${p.symbol}`],
    ['Entry', marketPrice(p.entryPrice)],
    ['Mark', marketPrice(p.markPrice)],
    ['Liquidation', p.liquidationPrice === null ? 'None' : marketPrice(p.liquidationPrice)],
    ['Stop', p.stopPrice === null ? '—' : marketPrice(p.stopPrice)],
    ['Target', p.takeProfitPrice === null ? '—' : marketPrice(p.takeProfitPrice)],
  ]
  return (
    <li className="border-b border-hairline py-3 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 text-left"
      >
        <AssetIcon symbol={p.symbol} size="md" />
        <span className="min-w-0 flex-1">
          <span className="block text-md font-semibold text-ink">
            {p.symbol}{' '}
            <span className={p.side === 'long' ? 'text-up' : 'text-down'}>
              {p.side} {Math.round(p.leverage)}x
            </span>
            <span className="ml-1.5 text-xs font-normal text-muted-ink">{p.marginMode}</span>
          </span>
          <span className="block text-xs text-muted-ink">
            {VENUES[p.venue].name} · {MODE_NAME[p.mode]}
          </span>
        </span>
        <span className="text-right">
          <Money value={p.unrealizedPnlUsd} signed tone className="block text-md font-semibold" />
          <span className={cn('num text-xs', p.returnOnMargin >= 0 ? 'text-up' : 'text-down')}>
            {signedPercent(p.returnOnMargin)}
          </span>
        </span>
        <ChevronDown
          className={cn('size-4 text-muted-ink transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {/* Six facts, one row when the card is wide enough for all six in full, else two rows of three
          (measured on the card, not the window: the card is narrow beside the book on laptops). */}
      <div className="@container mt-3">
        <dl className="grid grid-cols-3 gap-x-4 gap-y-2 @xl:grid-cols-6">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="text-2xs whitespace-nowrap text-muted-ink">{k}</dt>
              <dd className="num text-sm font-medium whitespace-nowrap text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      {open && (
        <div className="mt-3">
          <TradeActions conn={conn} target={{ kind: 'perp', p }} readOnly={false} />
        </div>
      )}
    </li>
  )
}

/**
 * What you hold on this coin, in the mode you're viewing: positions (with
 * the same presets as the lens: close, margin, stop, target, leverage) and
 * the orders still waiting (with Cancel).
 */
export function CoinPositions({
  symbol,
  connections,
  className,
}: {
  symbol: string
  connections: PortfolioConnection[]
  className?: string
}) {
  const [tab, setTab] = useState<'positions' | 'orders'>('positions')
  const positions = connections.flatMap((conn) =>
    conn.positions.filter((p) => p.symbol === symbol).map((p) => ({ conn, p })),
  )
  const orders: VenueOrder[] = connections.flatMap((conn) => conn.orders.filter((o) => o.symbol === symbol))
  return (
    <Card className={className}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-ink">Your {symbol}</h2>
        <SegmentedControl
          size="sm"
          label="Positions or orders"
          value={tab}
          onChange={(v) => setTab(v as typeof tab)}
          options={[
            { value: 'positions', label: `Positions ${positions.length}` },
            { value: 'orders', label: `Orders ${orders.length}` },
          ]}
        />
      </div>
      {tab === 'positions' ? (
        positions.length === 0 ? (
          <EmptyState
            compact
            title={`No ${symbol} position`}
            body="Open one with the ticket. It shows here with its stop and target."
          />
        ) : (
          <ul>
            {positions.map(({ conn, p }) => (
              <PositionRow key={`${conn.connectionId}:${p.instrument}:${p.side}`} conn={conn} p={p} />
            ))}
          </ul>
        )
      ) : orders.length === 0 ? (
        <EmptyState
          compact
          title="No orders waiting"
          body="Limits, stops, targets and TWAPs on this coin show here, with Cancel."
        />
      ) : (
        <OrderList orders={orders} connections={connections} />
      )}
    </Card>
  )
}
