'use client'

import { type EarnAction, type EarnProduct, VENUES } from '@soba/core'
import { Clock, Lock, Percent } from 'lucide-react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { Money } from '@/components/kit/money'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { PageHeader } from '@/components/ui/page-header'
import { ResponsiveSheet } from '@/components/ui/responsive-sheet'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { compactQty } from '@/lib/format'
import { useConnections, useEarn, useMe } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { actionLabel, apy } from './earn-format'
import { EarnTicket } from './earn-ticket'

/** HYPE staking signs with the owner's wallet in the browser: its kit loads only when the sheet opens. */
const HypeStake = dynamic(() => import('./hype-stake').then((m) => m.HypeStake), {
  ssr: false,
  loading: () => <Skeleton className="h-40 rounded-lg" />,
})

const whenText = (at: number) =>
  new Date(at).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

function ProductMark({ product }: { product: EarnProduct }) {
  return (
    <span className="relative shrink-0">
      <AssetIcon symbol={product.asset} size="lg" />
      <VenueLogo
        venue={product.venue}
        size="xs"
        className="absolute -right-1 -bottom-1 ring-2 ring-surface"
      />
    </span>
  )
}

/** One product as a row: what it is, where, its rate and terms, what you have in it, and its moves. */
function ProductRow({
  product,
  onOpen,
}: {
  product: EarnProduct
  onOpen: (product: EarnProduct, action: EarnAction) => void
}) {
  const pos = product.position
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-hairline px-4 py-4 last:border-b-0 sm:flex-nowrap sm:px-5">
      <ProductMark product={product} />
      <div className="min-w-0 flex-1">
        <p className="text-md font-semibold text-ink">
          {product.name} <span className="font-normal text-muted-ink">· {product.asset}</span>
        </p>
        <p className="truncate text-xs text-muted-ink">
          {VENUES[product.venue].name}
          {product.network ? ` · ${product.network}` : ''} · {product.terms}
        </p>
        {pos?.lockedUntil && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-warn">
            <Lock className="size-3" aria-hidden /> Locked until {whenText(pos.lockedUntil)}
          </p>
        )}
        {pos?.pending && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-ink">
            <Clock className="size-3" aria-hidden /> {compactQty(pos.pending.amount)} {product.asset} on the
            way back
          </p>
        )}
        {product.off && <p className="mt-0.5 text-xs text-muted-ink">{product.off}</p>}
      </div>
      <div className="flex flex-col items-end">
        <span className="num text-md font-semibold text-up">{apy(product.apy)}</span>
        <span className="text-2xs text-muted-ink">a year</span>
      </div>
      <div className="flex w-28 flex-col items-end max-sm:order-last max-sm:w-auto max-sm:flex-1 max-sm:items-start">
        {pos ? (
          <>
            <Money value={pos.valueUsd} className="text-md font-medium text-ink" />
            <span className="num text-xs text-muted-ink">
              {compactQty(pos.amount)} {product.asset}
            </span>
          </>
        ) : (
          <span className="num text-xs text-muted-ink">
            {product.available ? `${compactQty(product.available)} ${product.asset} free` : 'Nothing in it'}
          </span>
        )}
      </div>
      <div className="flex shrink-0 gap-1.5">
        {product.can.map((action) => (
          <Button
            key={action}
            size="sm"
            variant={action === 'deposit' ? 'primary' : 'secondary'}
            onClick={() => onOpen(product, action)}
          >
            {actionLabel(product, action)}
          </Button>
        ))}
      </div>
    </li>
  )
}

/**
 * Earn: what your money earns where it already sits. HYPE
 * staking and HLP on Hyperliquid, Tonstakers from a TON wallet, Aave and Lido
 * from an EVM wallet, and flexible savings on Binance and Bybit. Each move is
 * reviewed like a trade; wallet moves are approved in the wallet.
 */
export function EarnPage({
  connectionId,
  embedded = false,
}: {
  connectionId?: string
  embedded?: boolean
} = {}) {
  const earn = useEarn()
  const viewMode = useMe().data?.viewMode
  const mode = viewMode ?? 'live'
  const connections = useConnections()
  const [open, setOpen] = useState<{ product: EarnProduct; action: EarnAction } | null>(null)
  // On an app's page: only that app's products.
  const products = useMemo(
    () => (earn.data ?? []).filter((p) => !connectionId || p.connectionId === connectionId),
    [earn.data, connectionId],
  )
  const earning = useMemo(
    () =>
      products
        .filter((p) => p.position)
        .sort((a, b) => (b.position?.valueUsd ?? 0) - (a.position?.valueUsd ?? 0)),
    [products],
  )
  const more = useMemo(
    () => products.filter((p) => !p.position).sort((a, b) => (b.apy ?? -1) - (a.apy ?? -1)),
    [products],
  )
  const total = earning.reduce((sum, p) => sum + (p.position?.valueUsd ?? 0), 0)
  const yearly = earning.reduce((sum, p) => sum + (p.position?.valueUsd ?? 0) * (p.apy ?? 0), 0)
  const owner = open
    ? connections.data?.find((c) => c.id === open.product.connectionId)?.accountRef
    : undefined

  return (
    <>
      <PageHeader
        className={embedded ? 'sr-only' : undefined}
        title="Earn"
        description={`What your money earns where it already sits${viewMode ? ` · ${MODE_NAME[viewMode]}` : ''}`}
        actions={
          earning.length > 0 ? (
            <span className="flex flex-col items-end">
              <Money value={total} className="text-2xl font-semibold text-ink" />
              <span className="text-xs text-muted-ink">
                about <Money value={yearly} /> a year
              </span>
            </span>
          ) : undefined
        }
      />

      {earn.isError && (
        <InlineAlert tone="error">Earn can’t be read right now. This comes back by itself.</InlineAlert>
      )}

      {earn.isPending ? (
        <Loading label="Loading Earn" className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </Loading>
      ) : products.length === 0 ? (
        <EmptyState
          icon={Percent}
          title={`Nothing to earn on ${MODE_NAME[mode]} yet`}
          body="Connect Hyperliquid, a TON or EVM wallet, Binance or Bybit: each shows what its coins can earn."
          action={
            <Link href={ROUTES.connect} className={buttonClasses('primary', 'md')}>
              Connect an app
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {earning.length > 0 && (
            <Card padded={false} className="overflow-hidden">
              <CardHeader title="Earning now" className="mb-0 px-4 pt-4 sm:px-5 sm:pt-5" />
              <ul aria-label="Earning now">
                {earning.map((p) => (
                  <ProductRow
                    key={p.id}
                    product={p}
                    onOpen={(product, action) => setOpen({ product, action })}
                  />
                ))}
              </ul>
            </Card>
          )}
          {more.length > 0 && (
            <Card padded={false} className="overflow-hidden">
              <CardHeader
                title={earning.length ? 'Earn more' : 'Start earning'}
                description="On the apps you’ve connected, with the coins already there"
                className="mb-0 px-4 pt-4 sm:px-5 sm:pt-5"
              />
              <ul aria-label="Earn more">
                {more.map((p) => (
                  <ProductRow
                    key={p.id}
                    product={p}
                    onOpen={(product, action) => setOpen({ product, action })}
                  />
                ))}
              </ul>
            </Card>
          )}
          <p className="text-xs text-faint">
            Rates are each app’s own and change daily. Sōba never moves money between apps.
          </p>
        </div>
      )}

      <ResponsiveSheet
        open={open !== null}
        onOpenChange={(o) => !o && setOpen(null)}
        title={open ? `${actionLabel(open.product, open.action)} · ${open.product.name}` : ''}
        description={
          open
            ? `${VENUES[open.product.venue].name}${open.product.network ? ` · ${open.product.network}` : ''} · ${apy(open.product.apy)} a year`
            : undefined
        }
        icon={open ? <ProductMark product={open.product} /> : undefined}
      >
        {open &&
          (open.product.signer === 'browser' ? (
            owner ? (
              <HypeStake product={open.product} action={open.action} account={owner} />
            ) : (
              <Skeleton className="h-40 rounded-lg" />
            )
          ) : (
            <EarnTicket product={open.product} action={open.action} />
          ))}
      </ResponsiveSheet>
    </>
  )
}
