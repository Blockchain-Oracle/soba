'use client'

import { type Mode, practiceCanTrade, VENUE_ORDER, VENUES, type VenueId } from '@soba/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import Image from 'next/image'
import { useState } from 'react'
import { Contacts } from '@/components/apps/contacts'
import { ConnectPanel } from '@/components/connections/connect-panel'
import { ExchangeConnect } from '@/components/connections/exchange-connect'
import { HyperliquidConnect } from '@/components/connections/hyperliquid-connect'
import { HyperliquidRevoke } from '@/components/connections/hyperliquid-revoke'
import { PolymarketConnect } from '@/components/connections/polymarket-connect'
import { PolymarketTrading } from '@/components/connections/polymarket-trading'
import { WalletConnect } from '@/components/connections/wallet-connect'
import { WalletProvider, walletsEnabled } from '@/components/providers/wallet-provider'
import { CommandButton } from '@/components/ui/command-button'
import { api, type ConnectionDto } from '@/lib/api'
import { isExchangeVenue } from '@/lib/exchange-guides'
import { ago } from '@/lib/format'
import { keys, useConnections, usePortfolio } from '@/lib/queries'
import { useConfirmFocus } from '@/lib/use-confirm-focus'
import { cn } from '@/lib/utils'
import { CONNECTABLE, shortAddress, VENUE_LOGOS } from '@/lib/venues'

type Opening = { venue: VenueId; mode: Mode } | null

/**
 * Apps (§R8): every app Sōba connects, each with a Live and a Practice login.
 * Connecting happens in a focused panel; health and the reason for any problem
 * show in place; disconnecting deletes Sōba's key at once.
 */
export function AppsPage() {
  return (
    <WalletProvider>
      <AppsList />
    </WalletProvider>
  )
}

function AppsList() {
  const connections = useConnections()
  const [opening, setOpening] = useState<Opening>(null)
  const live = (connections.data ?? []).filter((c) => c.status === 'active' || c.status === 'error')

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-heading text-headline">Apps</h1>
        <p className="text-support mt-1 text-caption">
          One Live and one Practice login per app. Keys can trade, never withdraw.
        </p>
      </div>

      {connections.isPending ? (
        <div className="grid gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="panel h-40 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {[...VENUE_ORDER]
            // Apps you use first, then the rest in the usual order.
            .sort((a, b) => Number(live.some((c) => c.venue === b)) - Number(live.some((c) => c.venue === a)))
            .map((id) => (
              <AppCard
                key={id}
                id={id}
                connections={live.filter((c) => c.venue === id)}
                onConnect={(mode) => setOpening({ venue: id, mode })}
              />
            ))}
        </div>
      )}

      <ConnectPanel
        venue={opening?.venue ?? null}
        open={opening !== null}
        onOpenChange={(o) => !o && setOpening(null)}
      >
        {opening && isExchangeVenue(opening.venue) ? (
          <ExchangeConnect
            key={`${opening.venue}-${opening.mode}`}
            venue={opening.venue}
            presetMode={opening.mode}
            onDone={() => setOpening(null)}
          />
        ) : opening?.venue === 'gram' || opening?.venue === 'trust' ? (
          <WalletConnect
            key={`${opening.venue}-${opening.mode}`}
            venue={opening.venue}
            presetMode={opening.mode}
            onDone={() => setOpening(null)}
          />
        ) : opening?.venue === 'hyperliquid' || opening?.venue === 'polymarket' ? (
          walletsEnabled ? (
            opening.venue === 'hyperliquid' ? (
              <HyperliquidConnect presetMode={opening.mode} onDone={() => setOpening(null)} />
            ) : (
              <PolymarketConnect presetMode={opening.mode} onDone={() => setOpening(null)} />
            )
          ) : (
            <p className="text-[15px] text-down">Hyperliquid and Polymarket can’t be connected right now.</p>
          )
        ) : null}
      </ConnectPanel>
    </div>
  )
}

function AppCard({
  id,
  connections,
  onConnect,
}: {
  id: VenueId
  connections: ConnectionDto[]
  onConnect: (mode: Mode) => void
}) {
  const venue = VENUES[id]
  const ready = CONNECTABLE.includes(id)
  return (
    <article className="panel p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <Image
          src={VENUE_LOGOS[id]}
          alt=""
          width={44}
          height={44}
          className={cn('size-11 shrink-0 rounded-[12px]', !ready && 'opacity-60 grayscale')}
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] font-bold text-headline">{venue.name}</h2>
          <p className="text-sm text-caption">{venue.blurb}</p>
        </div>
        {!ready && (
          <span className="rounded-[8px] bg-control px-2 py-0.5 text-[12px] font-medium text-dim">
            Coming
          </span>
        )}
      </div>

      {ready && (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {(['live', 'test'] as const).map((mode) => (
              <Slot
                key={mode}
                id={id}
                mode={mode}
                connection={connections.find((c) => c.mode === mode) ?? null}
                onConnect={() => onConnect(mode)}
              />
            ))}
          </div>
          <details className="group mt-4">
            <summary className="touch-target flex w-fit cursor-pointer list-none items-center gap-1 text-sm font-medium text-caption hover:text-headline">
              How?<span className="sr-only"> Connecting {venue.name}</span>
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="mt-2 max-w-[720px] text-sm text-caption">{venue.connectWith}</p>
            {venue.test.note && <p className="mt-1 max-w-[720px] text-sm text-dim">{venue.test.note}</p>}
          </details>
          {venue.kind === 'wallet' && connections.length > 0 && (
            <Contacts family={id === 'gram' ? 'ton' : 'evm'} />
          )}
        </>
      )}
    </article>
  )
}

function Slot({
  id,
  mode,
  connection,
  onConnect,
}: {
  id: VenueId
  mode: Mode
  connection: ConnectionDto | null
  onConnect: () => void
}) {
  const venue = VENUES[id]
  const client = useQueryClient()
  const portfolio = usePortfolio('me')
  const [confirming, setConfirming] = useState(false)
  const focus = useConfirmFocus(confirming)
  const disconnect = useMutation({
    mutationFn: (connectionId: string) => api(`/api/connections/${connectionId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirming(false)
      void client.invalidateQueries({ queryKey: keys.connections })
      void client.invalidateQueries({ queryKey: ['portfolio'] })
      void client.invalidateQueries({ queryKey: ['activity'] })
    },
  })
  const available = mode === 'live' ? venue.live.available : venue.test.available
  const label = mode === 'live' ? 'Live' : `Practice · ${venue.test.label}`

  if (!available) {
    return (
      <div className="rounded-[14px] bg-raised p-4">
        <p className="text-sm font-medium text-dim">{mode === 'live' ? 'Live' : 'Practice'}</p>
        <p className="mt-1 text-[13px] text-dim">
          Not offered{mode === 'test' && venue.test.note ? `: ${venue.test.note}` : ''}
        </p>
      </div>
    )
  }

  if (!connection) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-[14px] border border-dashed border-rule p-4">
        <div>
          <p className="text-sm font-medium text-headline">{label}</p>
          <p className="text-[13px] text-caption">
            {venue.kind === 'wallet'
              ? mode === 'live'
                ? 'Your real wallet'
                : 'Test coins, no real value'
              : mode === 'live'
                ? 'Your real account'
                : practiceCanTrade(id)
                  ? 'Practice money, no risk'
                  : 'Your real bets, read-only'}
          </p>
        </div>
        <CommandButton size="sm" variant={mode === 'test' ? 'primary' : 'secondary'} onClick={onConnect}>
          Connect
          <span className="sr-only">
            {' '}
            {venue.name} {label}
          </span>
        </CommandButton>
      </div>
    )
  }

  // Live health from the dashboard's stream when this mode is the one in view; else the saved status.
  const streamed = portfolio.data?.connections.find((c) => c.connectionId === connection.id)
  const failing = streamed ? streamed.health === 'error' : connection.status === 'error'
  const reason = streamed?.lastError ?? connection.lastError
  // A Hyperliquid login that holds Sōba's agent can also be revoked at Hyperliquid on the way out.
  const revocable = id === 'hyperliquid' && Boolean(connection.meta.agentAddress) && walletsEnabled
  const expiresIn = connection.meta.validUntil
    ? Math.ceil((connection.meta.validUntil - Date.now()) / 86_400_000)
    : null

  return (
    <div className="flex flex-col gap-3 rounded-[14px] bg-raised p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium text-headline">
            <span className={cn('size-2 rounded-full', failing ? 'bg-down' : 'bg-status')} aria-hidden />
            {label}
          </p>
          <p className="num mt-0.5 truncate font-mono text-[13px] text-caption">
            {/* Wallets: the address as the wallet app shows it (TON's friendly form), shortened. */}
            {connection.meta.address
              ? shortAddress(connection.meta.address)
              : connection.accountRef.startsWith('0x') || connection.accountRef.startsWith('0:')
                ? shortAddress(connection.accountRef)
                : connection.accountRef}
          </p>
          <p className="text-[12px] text-dim">
            Connected {ago(connection.createdAt)}
            {expiresIn !== null && expiresIn > 0 ? ` · key expires in ${expiresIn} days` : ''}
            {connection.meta.ipLocked === true ? ' · locked to Sōba’s server' : ''}
          </p>
        </div>
        {!confirming && (
          <button
            ref={focus.trigger}
            type="button"
            onClick={() => setConfirming(true)}
            className="-mr-2 inline-flex min-h-11 shrink-0 items-center rounded-[8px] px-2 text-[13px] font-medium text-caption hover:bg-control hover:text-down"
          >
            Disconnect
            <span className="sr-only">
              {' '}
              {venue.name} {label}
            </span>
          </button>
        )}
      </div>
      {failing && reason && (
        <p className="rounded-[10px] bg-down-soft px-3 py-2 text-[13px] text-down">{reason}</p>
      )}
      {id === 'polymarket' && mode === 'live' && walletsEnabled && (
        <PolymarketTrading connection={connection} />
      )}
      {confirming && (
        <fieldset
          aria-labelledby={`disconnect-${connection.id}`}
          className="m-0 flex min-w-0 flex-col gap-3 border-0 rounded-[12px] bg-down-soft p-3"
        >
          <p id={`disconnect-${connection.id}`} className="text-[13px] text-body">
            Disconnect {venue.name} {mode === 'live' ? 'Live' : 'Practice'}? Sōba deletes its key now and
            stops showing this account.
            {revocable && ' To also cancel its approval on Hyperliquid, sign once in your wallet.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {revocable && (
              <HyperliquidRevoke
                connection={connection}
                disabled={disconnect.isPending}
                onRevoked={() => disconnect.mutate(connection.id)}
              />
            )}
            <CommandButton
              ref={focus.confirm}
              size="sm"
              variant={revocable ? 'secondary' : 'primary'}
              onClick={() => disconnect.mutate(connection.id)}
              disabled={disconnect.isPending}
              className={revocable ? undefined : 'bg-down text-on-down hover:bg-down/90'}
            >
              {disconnect.isPending ? 'Disconnecting…' : revocable ? 'Disconnect only' : 'Disconnect'}
            </CommandButton>
            <CommandButton size="sm" variant="secondary" onClick={() => setConfirming(false)}>
              Keep connected
            </CommandButton>
          </div>
        </fieldset>
      )}
    </div>
  )
}
