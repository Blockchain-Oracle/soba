'use client'

import type { PredictionPosition } from '@soba/core'
import { CircleCheck, CircleX, ExternalLink, Loader2, Trophy } from 'lucide-react'
import { WalletProvider, walletsEnabled } from '@/components/providers/wallet-provider'
import { Button, buttonClasses } from '@/components/ui/button'
import { money } from '@/lib/format'
import { cn } from '@/lib/utils'
import { type ClaimState, claimable, useClaim } from './use-claim'

/**
 * Claiming won bets (loaded only when there is something to claim: it brings
 * the wallet kit). The owner wallet signs; winnings land in the Polymarket
 * balance. Without wallet support on this server, Polymarket's own page claims.
 */

function Fallback({ usd, className }: { usd: number; className?: string }) {
  return (
    <a
      href="https://polymarket.com/portfolio"
      target="_blank"
      rel="noreferrer"
      className={cn(buttonClasses('primary', 'sm'), 'self-start', className)}
    >
      Claim {money(usd)} on Polymarket <ExternalLink className="size-3.5" aria-hidden />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

function StatusLine({ state }: { state: ClaimState }) {
  if (state.kind === 'idle') return null
  return (
    <p
      role="status"
      className={cn(
        'flex items-start gap-1.5 text-sm',
        state.kind === 'error' ? 'text-down' : state.kind === 'done' ? 'text-up' : 'text-muted-ink',
      )}
    >
      {state.kind === 'done' && <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />}
      {state.kind === 'error' && <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden />}
      {state.line}
    </p>
  )
}

function ClaimOne({ positions, className }: { positions: PredictionPosition[]; className?: string }) {
  const { claim, state, busy } = useClaim()
  const won = claimable(positions)
  const key = positions[0]?.conditionId ?? 'one'
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {won.positions.length > 0 && (
        <Button
          size="sm"
          className="self-start"
          disabled={busy}
          onClick={() => void claim(won.positions, key)}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Trophy className="size-4" aria-hidden />
          )}
          Claim {money(won.usd)}
        </Button>
      )}
      <StatusLine state={state} />
    </div>
  )
}

/** One won bet (or both sides of one market): Claim, then how it went. */
export function ClaimButton({
  positions,
  className,
}: {
  positions: PredictionPosition[]
  className?: string
}) {
  const won = claimable(positions)
  if (!walletsEnabled) return won.positions.length ? <Fallback usd={won.usd} className={className} /> : null
  return (
    <WalletProvider>
      <ClaimOne positions={positions} className={className} />
    </WalletProvider>
  )
}

function Banner({ positions }: { positions: PredictionPosition[] }) {
  const { claim, state, busy } = useClaim()
  const won = claimable(positions)
  return (
    <div
      className={cn(
        'mb-4 flex flex-wrap items-center gap-3 rounded-lg px-4 py-3 ring-1 ring-inset',
        state.kind === 'error' ? 'bg-down-soft ring-down/20' : 'bg-up-soft ring-up/20',
      )}
    >
      <Trophy className="size-5 shrink-0 text-up" aria-hidden />
      <div className="min-w-0 flex-1 text-sm text-ink">
        {state.kind === 'idle' ? (
          <p>
            <span className="font-semibold">{money(won.usd)} to claim</span> from {won.positions.length} won{' '}
            {won.positions.length === 1 ? 'bet' : 'bets'}
          </p>
        ) : (
          <StatusLine state={state} />
        )}
      </div>
      {won.positions.length > 0 &&
        (walletsEnabled ? (
          <Button size="sm" disabled={busy} onClick={() => void claim(won.positions, 'all')}>
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Claim all
          </Button>
        ) : (
          <Fallback usd={won.usd} />
        ))}
    </div>
  )
}

/** Won bets across every Polymarket login, with one button to claim them all. */
export function ClaimBanner({ positions }: { positions: PredictionPosition[] }) {
  if (!walletsEnabled) return <Banner positions={positions} />
  return (
    <WalletProvider>
      <Banner positions={positions} />
    </WalletProvider>
  )
}
