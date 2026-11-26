'use client'

import {
  condition,
  type Mode,
  networkOf,
  supportsNetwork,
  VENUE_ORDER,
  VENUES,
  type VenueId,
} from '@soba/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { Contacts } from '@/components/apps/contacts'
import { ConnectPanel } from '@/components/connections/connect-panel'
import { ExchangeConnect } from '@/components/connections/exchange-connect'
import { HyperliquidConnect } from '@/components/connections/hyperliquid-connect'
import { HyperliquidRevoke } from '@/components/connections/hyperliquid-revoke'
import { PolymarketConnect } from '@/components/connections/polymarket-connect'
import { PolymarketTrading } from '@/components/connections/polymarket-trading'
import { WalletConnect } from '@/components/connections/wallet-connect'
import { VenueLogo } from '@/components/kit/asset-icon'
import { FixLink } from '@/components/kit/fix-link'
import { WalletProvider, walletsEnabled } from '@/components/providers/wallet-provider'
import { Button } from '@/components/ui/button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { ResponsiveSheet } from '@/components/ui/responsive-sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { api, type ConnectionDto } from '@/lib/api'
import { isExchangeVenue } from '@/lib/exchange-guides'
import { ago } from '@/lib/format'
import { keys, useConnections, usePortfolio } from '@/lib/queries'
import { useConfirmFocus } from '@/lib/use-confirm-focus'
import { cn } from '@/lib/utils'
import { CONNECTABLE, shortAddress, VENUE_LOGOS } from '@/lib/venues'

type Opening = { venue: VenueId; mode: Mode; connectionId?: string } | null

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
  const [managing, setManaging] = useState<Opening>(null)
  const live = (connections.data ?? []).filter((c) => c.status === 'active' || c.status === 'error')

  // Arriving from a setup step ("?connect=hyperliquid&mode=test") opens that app's rounded-lg bg-surface shadow-sm straight away.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const venue = params.get('connect')
    const mode = params.get('mode') === 'live' ? 'live' : 'test'
    if (venue && (VENUE_ORDER as readonly string[]).includes(venue)) {
      if (params.get('manage'))
        setManaging({ venue: venue as VenueId, mode, connectionId: params.get('manage') ?? undefined })
      else setOpening({ venue: venue as VenueId, mode })
    }
  }, [])

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Apps</h1>
        <p className="mt-1 text-md text-muted-ink">
          The accounts your glasses show. Keys can trade, never withdraw.
        </p>
      </div>

      {connections.isPending ? (
        <div className="grid gap-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {GROUPS.map((group) => (
            <section key={group.title} aria-labelledby={`group-${group.title}`}>
              <h2 id={`group-${group.title}`} className="mb-3 text-sm font-medium text-muted-ink">
                {group.title}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {group.venues.map((id) => (
                  <AppTile
                    key={id}
                    id={id}
                    connections={live.filter((c) => c.venue === id)}
                    onConnect={(mode) => setOpening({ venue: id, mode })}
                    onManage={(mode) => setManaging({ venue: id, mode })}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <ManageSheet
        managing={managing}
        connections={live}
        onClose={() => setManaging(null)}
        onConnect={(m) => {
          setManaging(null)
          setOpening(m)
        }}
      />

      <ConnectPanel
        venue={opening?.venue ?? null}
        open={opening !== null}
        onOpenChange={(o) => !o && setOpening(null)}
      >
        {opening && !supportsNetwork(opening.venue, opening.mode) ? (
          <div className="flex flex-col gap-3">
            <p>{condition('practice-none', opening.venue, networkOf(opening.mode)).copy}</p>
            <FixLink condition={condition('practice-none', opening.venue, networkOf(opening.mode))} />
          </div>
        ) : opening && isExchangeVenue(opening.venue) ? (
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
            <InlineAlert tone="error">Hyperliquid and Polymarket can’t be connected right now.</InlineAlert>
          )
        ) : null}
      </ConnectPanel>
    </div>
  )
}

/** The apps, grouped the way the hackathon's tracks are. */
const GROUPS: { title: string; venues: VenueId[] }[] = [
  { title: 'Crypto & DeFi', venues: ['hyperliquid', 'polymarket', 'gram', 'trust'] },
  { title: 'Exchanges', venues: ['binance', 'bybit', 'okx', 'coinbase'] },
]

/** A network's short name on a tile: Mainnet, or the app's own word for its test one. */
function networkName(id: VenueId, mode: Mode): string {
  if (mode === 'live') return 'Mainnet'
  const label = VENUES[id].test.label
  return label === 'Demo Trading' ? 'Demo' : label
}

/**
 * One app: its logo and what it is, then one chip per network. A connected
 * network is filled (its dot red when it's failing) and opens its settings;
 * an open one says "+" and connects. Nothing else on the tile.
 */
function AppTile({
  id,
  connections,
  onConnect,
  onManage,
}: {
  id: VenueId
  connections: ConnectionDto[]
  onConnect: (mode: Mode) => void
  onManage: (mode: Mode) => void
}) {
  const venue = VENUES[id]
  const ready = CONNECTABLE.includes(id)
  return (
    <article className="flex flex-col gap-4 rounded-lg bg-surface p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <Image
          src={VENUE_LOGOS[id]}
          alt=""
          width={40}
          height={40}
          // All eight are on screen at once: no lazy loading.
          loading="eager"
          className={cn('size-10 shrink-0 rounded-md', !ready && 'opacity-60 grayscale')}
        />
        <div className="min-w-0">
          <h3 className="text-md font-semibold text-ink">{venue.name}</h3>
          <p className="truncate text-xs text-muted-ink">{venue.blurb}</p>
        </div>
      </div>
      {ready ? (
        <div className="mt-auto grid grid-cols-2 gap-2">
          {(['test', 'live'] as const).map((mode) => {
            const available = mode === 'live' ? venue.live.available : venue.test.available
            const connection = connections.find((c) => c.mode === mode)
            const name = networkName(id, mode)
            if (!available) {
              return (
                <span
                  key={mode}
                  className="flex h-9 items-center justify-center rounded-md text-xs text-faint ring-1 ring-hairline ring-inset"
                >
                  {mode === 'live' ? 'No mainnet' : 'No test network'}
                </span>
              )
            }
            if (connection) {
              const failing = connection.status === 'error'
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onManage(mode)}
                  className={cn(
                    'flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors',
                    failing ? 'bg-down-soft text-down' : 'bg-up-soft text-up hover:bg-up-soft/70',
                  )}
                >
                  <span aria-hidden className={cn('size-1.5 rounded-full', failing ? 'bg-down' : 'bg-up')} />
                  {name}
                  <span className="sr-only"> connected. Manage {venue.name}</span>
                </button>
              )
            }
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onConnect(mode)}
                className="flex h-9 items-center justify-center gap-1 rounded-md bg-control text-sm font-medium text-ink transition-colors hover:bg-control-hover"
              >
                <Plus className="size-3.5 text-muted-ink" aria-hidden />
                {name}
                <span className="sr-only">: connect {venue.name}</span>
              </button>
            )
          })}
        </div>
      ) : (
        <span className="mt-auto self-start rounded-sm bg-control px-2 py-0.5 text-xs font-medium text-muted-ink">
          Coming
        </span>
      )}
    </article>
  )
}

/** A connected network's settings in a side panel: its account, health, trading switch and disconnect. */
function ManageSheet({
  managing,
  connections,
  onClose,
  onConnect,
}: {
  managing: Opening
  connections: ConnectionDto[]
  onClose: () => void
  onConnect: (opening: NonNullable<Opening>) => void
}) {
  const id = managing?.venue
  const venue = id ? VENUES[id] : null
  const connection = managing
    ? (connections.find(
        (c) =>
          c.venue === managing.venue &&
          c.mode === managing.mode &&
          (!managing.connectionId || c.id === managing.connectionId),
      ) ?? null)
    : null
  return (
    <ResponsiveSheet
      open={managing !== null}
      onOpenChange={(open) => !open && onClose()}
      title={venue && managing ? `${venue.name} ${networkName(managing.venue, managing.mode)}` : ''}
      icon={id ? <VenueLogo venue={id} size="md" /> : null}
      width="sm"
    >
      {managing && venue && (
        <div className="flex flex-col gap-4">
          <Slot
            id={managing.venue}
            mode={managing.mode}
            connection={connection}
            onConnect={() => onConnect(managing)}
          />
          <div>
            <p className="text-sm font-medium text-ink">How it connects</p>
            <p className="mt-1 text-sm text-muted-ink">{venue.connectWith}</p>
          </div>
          {venue.kind === 'wallet' && connection && (
            <Contacts family={managing.venue === 'gram' ? 'ton' : 'evm'} />
          )}
        </div>
      )}
    </ResponsiveSheet>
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
  const label = mode === 'live' ? 'Mainnet' : venue.test.label

  if (!available) {
    return (
      <div className="rounded-md bg-raised p-4">
        <p className="text-sm font-medium text-muted-ink">{mode === 'live' ? 'Mainnet' : venue.test.label}</p>
        <p className="mt-1 text-sm text-muted-ink">
          Not offered{mode === 'test' && venue.test.note ? `: ${venue.test.note}` : ''}
        </p>
      </div>
    )
  }

  if (!connection) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-dashed border-rule p-4">
        <div>
          <p className="text-sm font-medium text-ink">{label}</p>
          <p className="text-sm text-muted-ink">
            {venue.kind === 'wallet'
              ? mode === 'live'
                ? 'Your real wallet'
                : 'Test coins, no real value'
              : mode === 'live'
                ? 'Your real account'
                : supportsNetwork(id, 'test')
                  ? 'Test money, no risk'
                  : 'Your real bets, read-only'}
          </p>
        </div>
        <Button size="sm" variant={mode === 'test' ? 'primary' : 'secondary'} onClick={onConnect}>
          Connect
          <span className="sr-only">
            {' '}
            {venue.name} {label}
          </span>
        </Button>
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
    <div className="flex flex-col gap-3 rounded-md bg-raised p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium text-ink">
            <span className={cn('size-2 rounded-full', failing ? 'bg-down' : 'bg-status')} aria-hidden />
            {label}
          </p>
          <p className="num mt-0.5 truncate font-mono text-sm text-muted-ink">
            {/* Wallets: the address as the wallet app shows it (TON's friendly form), shortened. */}
            {connection.meta.address
              ? shortAddress(connection.meta.address)
              : connection.accountRef.startsWith('0x') || connection.accountRef.startsWith('0:')
                ? shortAddress(connection.accountRef)
                : connection.accountRef}
          </p>
          <p className="text-xs text-muted-ink">
            Connected {ago(connection.createdAt)}
            {expiresIn !== null && expiresIn > 0 ? ` · key expires in ${expiresIn} days` : ''}
            {connection.meta.ipLocked === true ? ' · locked to Sōba’s server' : ''}
          </p>
        </div>
        {!confirming && (
          <Button
            ref={focus.trigger}
            variant="ghost-danger"
            size="sm"
            onClick={() => setConfirming(true)}
            className="-mr-2"
          >
            Disconnect
            <span className="sr-only">
              {' '}
              {venue.name} {label}
            </span>
          </Button>
        )}
      </div>
      {failing && reason && <InlineAlert tone="error">{reason}</InlineAlert>}
      {/* The lens says "Approval expired: approve on the website" when Hyperliquid no longer knows
          Sōba's agent: this is where. A new approval replaces the old one; nothing else changes. */}
      {id === 'hyperliquid' && !confirming && (
        <div className="flex items-center justify-between gap-3 rounded-md bg-control/60 p-3">
          <p className="text-sm text-muted-ink">
            Orders refused with “approval expired”? Approve Sōba again in your wallet.
          </p>
          <Button size="sm" variant="secondary" onClick={onConnect}>
            Approve again
            <span className="sr-only"> on Hyperliquid {label}</span>
          </Button>
        </div>
      )}
      {!confirming && <TradingSwitch connection={connection} name={`${venue.name} ${label}`} />}
      {id === 'polymarket' && mode === 'live' && walletsEnabled && (
        <PolymarketTrading connection={connection} />
      )}
      {confirming && (
        <fieldset
          aria-labelledby={`disconnect-${connection.id}`}
          className="m-0 flex min-w-0 flex-col gap-3 border-0 rounded-md bg-down-soft p-3"
        >
          <p id={`disconnect-${connection.id}`} className="text-sm text-body">
            Disconnect {venue.name} {mode === 'live' ? 'Mainnet' : venue.test.label}? Sōba deletes its key now
            and stops showing this account.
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
            <Button
              ref={focus.confirm}
              size="sm"
              variant={revocable ? 'secondary' : 'primary'}
              onClick={() => disconnect.mutate(connection.id)}
              disabled={disconnect.isPending}
              className={revocable ? undefined : 'bg-down text-on-down hover:bg-down/90'}
            >
              {disconnect.isPending ? 'Disconnecting…' : revocable ? 'Disconnect only' : 'Disconnect'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
              Keep connected
            </Button>
          </div>
        </fieldset>
      )}
    </div>
  )
}

/**
 * Trading on or off for one login (plan R4-7). Off, the app still shows its
 * numbers on the website and the glasses, but Sōba sends nothing there: no
 * lens action, spoken order, website trade or shortcut.
 */
function TradingSwitch({ connection, name }: { connection: ConnectionDto; name: string }) {
  const client = useQueryClient()
  const on = connection.meta.tradingPaused !== true
  const toggle = useMutation({
    mutationFn: (next: boolean) =>
      api(`/api/connections/${connection.id}/trading`, { method: 'PUT', json: { on: next } }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: keys.connections })
      void client.invalidateQueries({ queryKey: ['portfolio'] })
      void client.invalidateQueries({ queryKey: ['activity'] })
    },
  })
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2.5 ring-1 ring-hairline ring-inset">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{on ? 'Trading on' : 'Trading paused'}</p>
        <p className="text-xs text-muted-ink">
          {on ? 'Sōba can act here when you confirm' : 'Shows its numbers; sends nothing'}
        </p>
      </div>
      <Switch
        checked={toggle.isPending ? (toggle.variables ?? on) : on}
        onChange={(next) => toggle.mutate(next)}
        disabled={toggle.isPending}
        label={`Trading on ${name}`}
      />
    </div>
  )
}
