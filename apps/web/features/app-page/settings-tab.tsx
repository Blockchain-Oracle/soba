'use client'

import { type PortfolioConnection, VENUES } from '@soba/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { type ReactNode, useState } from 'react'
import { toast } from 'sonner'
import { MODE_NAME } from '@/components/app/mode-switch'
import { LoginPill } from '@/components/kit/app-mark'
import { walletsEnabled } from '@/components/providers/wallet-provider'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { api, type ConnectionDto } from '@/lib/api'
import { ago } from '@/lib/format'
import { loginStatus } from '@/lib/graph'
import { keys, useConnections } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { shortAddress } from '@/lib/venues'
import { Contacts } from './contacts'
import { TradingSwitch } from './trading-switch'

const WalletParts = dynamic(() => import('./wallet-parts'), {
  ssr: false,
  loading: () => <Skeleton className="h-10 rounded-md" />,
})

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="text-sm text-muted-ink">{label}</span>
      <span className="min-w-0 text-sm text-ink">{children}</span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-muted-ink">{title}</h2>
      {children}
    </section>
  )
}

/** The login as people know it: a wallet's address, a profile's name, an exchange's UID. */
function who(dto: ConnectionDto): string {
  if (dto.meta.profileName) return dto.meta.profileName
  const ref = dto.meta.address ?? dto.accountRef
  return ref.startsWith('0x') || ref.startsWith('0:') || ref.length > 24 ? shortAddress(ref) : ref
}

/**
 * One app's settings (`34-connect-flows.md`, "Afterwards"): what it's
 * connected as and what Sōba can do there, the switch to pause trading, the
 * app's own next step (change key, approve again, trading for Polymarket,
 * contacts for wallets), and disconnect, which deletes Sōba's key at once.
 */
export function SettingsTab({ connection }: { connection: PortfolioConnection }) {
  const c = connection
  const venue = VENUES[c.venue]
  const dto = useConnections().data?.find((d) => d.id === c.connectionId) ?? null
  const openConnect = useConnectDialog()
  const blocked = loginStatus(c)
  const exchange = venue.kind === 'exchange'
  const agent = c.venue === 'hyperliquid' && Boolean(dto?.meta.agentAddress)
  const expiresIn = dto?.meta.validUntil ? Math.ceil((dto.meta.validUntil - Date.now()) / 86_400_000) : null

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <Section title="Connection">
        <div className="divide-y divide-hairline rounded-lg bg-surface px-5 shadow-sm">
          <Row label="Connected as">
            <span className="num">{dto ? who(dto) : shortAddress(c.accountRef)}</span>
          </Row>
          <Row label="World">
            <span className={cn(c.mode === 'test' && 'text-practice')}>{MODE_NAME[c.mode]}</span>
          </Row>
          {dto ? <Row label="Since">{ago(dto.createdAt)}</Row> : null}
          {expiresIn !== null && expiresIn > 0 ? <Row label="Approval ends">in {expiresIn} days</Row> : null}
          {dto?.meta.ipLocked != null ? (
            <Row label="Key locked to Sōba’s server">{dto.meta.ipLocked ? 'Yes' : 'No'}</Row>
          ) : null}
          <Row label="Can Sōba trade here?">
            <LoginPill condition={blocked} />
          </Row>
        </div>
      </Section>

      {dto ? (
        <Section title="Trading">
          {/* Pausing only means something where Sōba can trade (not a read-only login). */}
          {!blocked || blocked.id === 'paused' ? (
            <TradingSwitch connection={dto} name={`${venue.name} ${MODE_NAME[c.mode]}`} />
          ) : null}
          {c.venue === 'hyperliquid' ? (
            <ActionRow
              text={
                agent
                  ? 'Orders refused with “approval expired”? One new approval replaces the old one.'
                  : 'Read-only now. One approval lets Sōba trade, never withdraw.'
              }
              action={agent ? 'Approve again' : 'Approve trading'}
              onClick={() => openConnect('hyperliquid', c.mode)}
            />
          ) : null}
          {c.venue === 'polymarket' && walletsEnabled ? (
            <WalletParts part="polymarket-trading" connection={dto} />
          ) : null}
        </Section>
      ) : null}

      {venue.kind === 'wallet' && dto ? (
        <Section title="Contacts">
          <Contacts family={c.venue === 'gram' ? 'ton' : 'evm'} />
        </Section>
      ) : null}

      <Section title="Change or remove">
        <ActionRow
          text={
            exchange
              ? 'Paste a new key. The old one is deleted.'
              : c.venue === 'polymarket'
                ? 'Connect another Polymarket account in its place.'
                : 'Connect another wallet in its place.'
          }
          action={exchange ? 'Change key' : 'Change account'}
          onClick={() => openConnect(c.venue, c.mode)}
        />
        {dto ? <Disconnect dto={dto} revocable={agent && walletsEnabled} /> : null}
      </Section>
    </div>
  )
}

function ActionRow({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface px-4 py-3 shadow-sm">
      <p className="min-w-0 flex-1 text-sm text-muted-ink">{text}</p>
      <Button size="sm" variant="secondary" onClick={onClick}>
        {action}
      </Button>
    </div>
  )
}

/** Disconnect, confirmed first: Sōba deletes its key now. A Hyperliquid approval can also be cancelled there. */
function Disconnect({ dto, revocable }: { dto: ConnectionDto; revocable: boolean }) {
  const venue = VENUES[dto.venue as keyof typeof VENUES]
  const [asking, setAsking] = useState(false)
  const router = useRouter()
  const client = useQueryClient()
  const remove = useMutation({
    mutationFn: () => api(`/api/connections/${dto.id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await Promise.all(
        [keys.connections, ['portfolio'], ['activity']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      )
      toast(`${venue.name} disconnected`)
      router.push(ROUTES.app)
    },
  })
  if (!asking)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface px-4 py-3 shadow-sm">
        <p className="min-w-0 flex-1 text-sm text-muted-ink">
          Sōba deletes its key and stops showing this account.
        </p>
        <Button size="sm" variant="ghost-danger" onClick={() => setAsking(true)}>
          Disconnect
        </Button>
      </div>
    )
  return (
    <div
      role="alertdialog"
      aria-label={`Disconnect ${venue.name}`}
      className="flex flex-col gap-3 rounded-lg bg-down-soft px-4 py-3"
    >
      <p className="text-sm text-ink">
        Disconnect {venue.name}? Sōba deletes its key now.
        {revocable ? ' To also cancel its approval on Hyperliquid, sign once in your wallet.' : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        {revocable ? (
          <WalletParts
            part="hyperliquid-revoke"
            connection={dto}
            disabled={remove.isPending}
            onRevoked={() => remove.mutate()}
          />
        ) : null}
        <Button
          size="sm"
          variant={revocable ? 'secondary' : 'primary'}
          className={revocable ? undefined : 'bg-down text-on-down hover:bg-down/90'}
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          {remove.isPending ? 'Disconnecting…' : revocable ? 'Disconnect only' : 'Disconnect'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
          Keep it
        </Button>
      </div>
    </div>
  )
}
