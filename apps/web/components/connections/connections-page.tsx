'use client'

import { modeLabelFor, VENUE_ORDER, VENUES, type VenueId } from '@soba/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, MoreHorizontal, ShieldCheck, Unplug } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'
import { ConnectPanel } from '@/components/connections/connect-panel'
import { ExchangeConnect } from '@/components/connections/exchange-connect'
import { HyperliquidConnect } from '@/components/connections/hyperliquid-connect'
import { CommandButton } from '@/components/ui/command-button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { api, type ConnectionDto } from '@/lib/api'
import { isExchangeVenue } from '@/lib/exchange-guides'
import { cn } from '@/lib/utils'
import { CONNECTABLE, TRACK_LABEL, VENUE_LOGOS } from '@/lib/venues'
import { reownProjectId } from '@/lib/wallet-config'

function VenueLogo({ id, size = 36 }: { id: VenueId; size?: number }) {
  const logo = VENUE_LOGOS[id]
  return logo ? (
    <Image
      src={logo}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-[8px]"
      style={{ width: size, height: size }}
    />
  ) : (
    <span className="shrink-0 bg-band" style={{ width: size, height: size }} />
  )
}

function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

export function ConnectionsPage() {
  const queryClient = useQueryClient()
  const [openVenue, setOpenVenue] = useState<VenueId | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)

  const connections = useQuery({
    queryKey: ['connections'],
    queryFn: () => api<{ connections: ConnectionDto[] }>('/api/connections').then((r) => r.connections),
  })
  const disconnect = useMutation({
    mutationFn: (id: string) => api(`/api/connections/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirming(null)
      void queryClient.invalidateQueries({ queryKey: ['connections'] })
      void queryClient.invalidateQueries({ queryKey: ['activity'] })
    },
  })

  const active = (connections.data ?? []).filter((c) => c.status === 'active')

  return (
    <div className="flex flex-col gap-16">
      <div className="flex flex-col gap-5">
        <p className="eyebrow">Connections</p>
        <h1 className="display max-w-[960px] text-[30px] sm:text-[52px]">
          Connect what you trade.{' '}
          <span className="dim">
            Each key can trade, never withdraw. Test uses the provider’s own practice account.
          </span>
        </h1>
      </div>

      <section aria-labelledby="connected" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="connected" className="eyebrow text-headline">
            Connected · {active.length}
          </h2>
          <Link
            href="/app/activity"
            className="flex items-center gap-1.5 text-[14px] text-caption transition-colors hover:text-headline"
          >
            Activity <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </div>

        {connections.isPending ? (
          <div className="ruled grid-cols-1">
            {[0, 1].map((i) => (
              <div key={i} className="h-[76px] animate-pulse bg-band/40" />
            ))}
          </div>
        ) : active.length === 0 ? (
          <div className="flex flex-col items-start gap-5 border border-dashed border-edge p-8">
            <ShieldCheck aria-hidden className="size-6 text-command" />
            <div>
              <p className="text-[20px] tracking-[-0.03em] text-headline">Nothing connected yet.</p>
              <p className="mt-1 max-w-[520px] text-[15px] text-caption">
                Start with a practice account: Hyperliquid Testnet or Bybit Demo. No real money, same glasses.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <CommandButton variant="command" onClick={() => setOpenVenue('hyperliquid')}>
                Hyperliquid Testnet
              </CommandButton>
              <CommandButton variant="secondary" onClick={() => setOpenVenue('bybit')}>
                Bybit Demo
              </CommandButton>
            </div>
          </div>
        ) : (
          <ul className="ruled grid-cols-1">
            {active.map((c) => {
              const id = c.venue as VenueId
              const venue = VENUES[id]
              const expiresIn = c.meta.validUntil
                ? Math.ceil((c.meta.validUntil - Date.now()) / 86_400_000)
                : null
              return (
                <li key={c.id} className="flex flex-col gap-4 px-4 py-4 sm:px-5">
                  <div className="flex items-center gap-4">
                    <VenueLogo id={id} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <p className="text-[17px] text-headline">{venue.name}</p>
                        <span
                          className={cn(
                            'eyebrow border px-1.5 py-1',
                            c.mode === 'live'
                              ? 'border-headline/40 text-headline'
                              : 'border-command/40 text-command',
                          )}
                        >
                          {modeLabelFor(id, c.mode)}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[14px] text-caption">
                        <span className="font-mono">
                          {c.accountRef.length > 20
                            ? `${c.accountRef.slice(0, 6)}…${c.accountRef.slice(-4)}`
                            : c.accountRef}
                        </span>
                        <span>Connected {ago(c.createdAt)}</span>
                        {c.mode === 'live' && c.meta.ipLocked === true && (
                          <span className="text-command">IP-locked</span>
                        )}
                        {c.mode === 'live' && c.meta.ipLocked === false && (
                          <span className="text-warn">Not IP-locked</span>
                        )}
                        {expiresIn !== null && <span>Agent expires in {expiresIn} days</span>}
                      </p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="flex size-9 shrink-0 items-center justify-center rounded-full text-caption transition-colors hover:bg-band hover:text-headline"
                        aria-label={`Options for ${venue.name}`}
                      >
                        <MoreHorizontal aria-hidden className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="rounded-none border-edge bg-panel">
                        <DropdownMenuItem
                          onSelect={() => setConfirming(c.id)}
                          className="text-down focus:text-down"
                        >
                          <Unplug aria-hidden /> Disconnect…
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  {confirming === c.id && (
                    <div
                      role="alertdialog"
                      aria-label={`Disconnect ${venue.name}`}
                      className="flex flex-col gap-3 border border-down/40 bg-down/5 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <p className="text-[15px] text-body">
                        Disconnect {venue.name} {modeLabelFor(id, c.mode)}? Sōba deletes its key now and stops
                        showing it.
                      </p>
                      <div className="flex shrink-0 gap-2">
                        <CommandButton
                          size="sm"
                          onClick={() => disconnect.mutate(c.id)}
                          disabled={disconnect.isPending}
                          className="bg-down text-white hover:bg-down/90"
                        >
                          {disconnect.isPending ? 'Disconnecting…' : 'Disconnect'}
                        </CommandButton>
                        <CommandButton size="sm" variant="secondary" onClick={() => setConfirming(null)}>
                          Keep
                        </CommandButton>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="available" className="flex flex-col gap-4">
        <h2 id="available" className="eyebrow text-headline">
          Available
        </h2>
        <ul className="ruled grid-cols-1 md:grid-cols-2">
          {VENUE_ORDER.map((id) => {
            const venue = VENUES[id]
            const ready = CONNECTABLE.includes(id)
            const count = active.filter((c) => c.venue === id).length
            return (
              <li key={id} className="flex items-center gap-4 px-4 py-4 sm:px-5">
                <VenueLogo id={id} />
                <div className="min-w-0 flex-1">
                  <p className="text-[17px] text-headline">{venue.name}</p>
                  <p className="truncate text-[14px] text-caption">
                    {TRACK_LABEL[venue.track]} ·{' '}
                    {venue.test.available ? `Test: ${venue.test.label}` : 'Live, read-only'}
                  </p>
                </div>
                {ready ? (
                  <CommandButton size="sm" variant="secondary" onClick={() => setOpenVenue(id)}>
                    {count ? 'Add another' : 'Connect'}
                  </CommandButton>
                ) : (
                  <span className="eyebrow">Soon</span>
                )}
              </li>
            )
          })}
          {VENUE_ORDER.length % 2 === 1 && <li aria-hidden className="max-md:hidden" />}
        </ul>
      </section>

      <ConnectPanel
        venue={openVenue}
        open={openVenue !== null}
        onOpenChange={(open) => !open && setOpenVenue(null)}
      >
        {openVenue && isExchangeVenue(openVenue) ? (
          <ExchangeConnect key={openVenue} venue={openVenue} onDone={() => setOpenVenue(null)} />
        ) : openVenue === 'hyperliquid' ? (
          reownProjectId ? (
            <HyperliquidConnect onDone={() => setOpenVenue(null)} />
          ) : (
            <p className="text-[15px] text-down">Wallet connections aren’t configured on this server yet.</p>
          )
        ) : null}
      </ConnectPanel>
    </div>
  )
}
