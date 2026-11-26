'use client'

import {
  type Capabilities,
  type PortfolioConnection,
  type Position,
  PRESET_CHOICES,
  type PredictionPosition,
  type TicketView,
  type TradeReceipt,
  type TradeRequest,
} from '@soba/core'
import { Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { useAlertPrefs, usePrepareTrade } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { ReceiptLine, TicketCard } from './ticket-card'

interface Choice {
  label: string
  request: TradeRequest
}

/** The presets a position offers, the same sizes as its card on the glasses. */
function positionChoices(
  conn: PortfolioConnection,
  p: Position,
  presets: {
    closePercents: number[]
    marginStepUsd: number
    stopDistancePct: number
    targetDistancePct: number
  },
): Choice[] {
  const at = { connectionId: conn.connectionId, instrument: p.instrument, side: p.side } as const
  const choices: Choice[] = presets.closePercents.map((percent) => ({
    label: percent === 100 ? 'Close all' : `Close ${percent}%`,
    request: { kind: 'close', ...at, percent },
  }))
  if (p.marginMode === 'isolated') {
    choices.push(
      {
        label: `Add $${presets.marginStepUsd} margin`,
        request: { kind: 'margin', ...at, deltaUsd: presets.marginStepUsd },
      },
      {
        label: `Remove $${presets.marginStepUsd}`,
        request: { kind: 'margin', ...at, deltaUsd: -presets.marginStepUsd },
      },
    )
  }
  choices.push(
    p.stopPrice === null
      ? {
          label: `Stop ${presets.stopDistancePct}% away`,
          request: { kind: 'stop', ...at, distancePct: presets.stopDistancePct },
        }
      : { label: 'Clear stop', request: { kind: 'clearStop', ...at } },
  )
  // Hyperliquid reads targets back, so it can set and clear them (exchanges: in their own app for now).
  if (p.venue === 'hyperliquid') {
    choices.push(
      p.takeProfitPrice === null
        ? {
            label: `Target +${presets.targetDistancePct}%`,
            request: { kind: 'target', ...at, distancePct: presets.targetDistancePct },
          }
        : { label: 'Clear target', request: { kind: 'clearTarget', ...at } },
    )
  }
  // Leverage: one step either way from where it is.
  const now = Math.round(p.leverage)
  const up = PRESET_CHOICES.leverageSteps.find((l) => l > now)
  const down = [...PRESET_CHOICES.leverageSteps].reverse().find((l) => l < now)
  for (const leverage of [down, up]) {
    if (leverage !== undefined)
      choices.push({ label: `Leverage ${leverage}x`, request: { kind: 'leverage', ...at, leverage } })
  }
  return choices
}

function betChoices(conn: PortfolioConnection, b: PredictionPosition, buyMoreUsd: number): Choice[] {
  const at = { connectionId: conn.connectionId, tokenId: b.tokenId } as const
  return [
    { label: 'Sell half', request: { kind: 'sellBet', ...at, percent: 50 } },
    { label: 'Sell all', request: { kind: 'sellBet', ...at, percent: 100 } },
    { label: `Buy $${buyMoreUsd} more`, request: { kind: 'buyBet', ...at, usd: buyMoreUsd } },
  ]
}

/**
 * Act on a position or a bet from the website: pick a preset, read it back,
 * confirm. The same checks, sizes and words as the glasses; nothing is sent
 * until Confirm.
 */
export function TradeActions({
  conn,
  target,
  readOnly,
}: {
  conn: PortfolioConnection
  target: { kind: 'perp'; p: Position } | { kind: 'bet'; p: PredictionPosition }
  readOnly: boolean
}) {
  const prefs = useAlertPrefs()
  const prepare = usePrepareTrade()
  const [ticket, setTicket] = useState<TicketView | null>(null)
  const [receipt, setReceipt] = useState<TradeReceipt | null>(null)
  const caps: Capabilities = conn.capabilities

  if (readOnly)
    return (
      <p className="rounded-md bg-raised p-3 text-sm text-muted-ink">A public account, shown read-only.</p>
    )
  const can = target.kind === 'perp' ? caps.can.includes('manage') : caps.can.includes('bet')
  if (!can) {
    return (
      <p className="rounded-md bg-raised p-3 text-sm text-muted-ink">
        {caps.off ?? 'This login can’t trade from Sōba.'}{' '}
        <Link href={ROUTES.apps} className="font-medium text-accent-ink hover:underline">
          Open Apps
        </Link>
      </p>
    )
  }
  const presets = prefs.data?.settings.presets
  if (!presets) return null
  const choices =
    target.kind === 'perp'
      ? positionChoices(conn, target.p, presets)
      : betChoices(conn, target.p, presets.buyMoreUsd)

  return (
    <section aria-label="Act on it" className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-ink">Act on it</h3>
      {ticket ? (
        <TicketCard
          ticket={ticket}
          onCancel={() => setTicket(null)}
          onDone={(r) => {
            setTicket(null)
            setReceipt(r)
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {choices.map((c) => (
            <Button
              key={c.label}
              variant="secondary"
              size="sm"
              disabled={prepare.isPending}
              onClick={() => {
                setReceipt(null)
                prepare.mutate(c.request, {
                  onSuccess: (r) => ('ticket' in r ? setTicket(r.ticket) : setReceipt(r.receipt)),
                  onError: (err) =>
                    setReceipt({
                      ok: false,
                      title: '',
                      headline: err instanceof ApiError ? err.message : 'Couldn’t check that',
                    }),
                })
              }}
            >
              {prepare.isPending && prepare.variables === c.request && (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              )}
              {c.label}
            </Button>
          ))}
        </div>
      )}
      {receipt && <ReceiptLine receipt={receipt} />}
      <p className="text-xs text-faint">
        The same sizes as your glasses. Change them in Glasses → Action sizes.
      </p>
    </section>
  )
}
