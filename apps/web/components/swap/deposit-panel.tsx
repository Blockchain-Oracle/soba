'use client'

import { VENUES } from '@soba/core'
import { ExternalLink, Loader2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { BrandQR } from '@/components/kit/qr'
import { buttonClasses } from '@/components/ui/button'
import { ChoiceMenu } from '@/components/ui/choice-menu'
import { CopyButton } from '@/components/ui/copy-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { ApiError } from '@/lib/api'
import { useDepositAddress } from '@/lib/queries'
import type { SpotConnection } from './coins'

/** Networks an exchange deposit address can be read for (CCXT's shared names) and what people call them. */
const NETWORKS = [
  { value: 'TRC20', label: 'Tron' },
  { value: 'ERC20', label: 'Ethereum' },
  { value: 'ARB', label: 'Arbitrum' },
  { value: 'SOL', label: 'Solana' },
  { value: 'BEP20', label: 'BNB Chain' },
]

const short = (address: string) =>
  address.length > 16 ? `${address.slice(0, 8)}…${address.slice(-6)}` : address

/** A venue's own page for the step Sōba can't do for you (Hyperliquid deposits come from your wallet). */
function Outside({
  conn,
  lines,
  href,
  action,
}: {
  conn: SpotConnection
  lines: string[]
  href?: string
  action?: string
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl bg-raised px-5 py-6 text-center ring-1 ring-hairline ring-inset">
      <span className="flex items-center">
        <VenueLogo venue={conn.venue} size="lg" className="ring-4 ring-raised" />
        <AssetIcon symbol={conn.spot.quote} size="lg" className="-ml-2.5 ring-4 ring-raised" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-md font-semibold text-ink">{lines[0]}</p>
        {lines.slice(1).map((line) => (
          <p key={line} className="text-sm text-muted-ink">
            {line}
          </p>
        ))}
      </div>
      {href && action && (
        <a href={href} target="_blank" rel="noreferrer" className={buttonClasses('secondary', 'md')}>
          {action}
          <ExternalLink className="size-3.5" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </div>
  )
}

/**
 * Where money comes in for this login. Exchanges on Mainnet: the account's own
 * deposit address as a QR, for the coin and network picked. Hyperliquid takes
 * USDC sent from the wallet itself, so it points to its deposit page; Testnet
 * money comes from the faucet; exchange demos come with their own.
 */
export function DepositPanel({ conn }: { conn: SpotConnection }) {
  const name = VENUES[conn.venue].name
  const exchange = conn.capabilities.can.includes('deposit')
  const [coin, setCoin] = useState<'USDT' | 'USDC'>('USDT')
  const [network, setNetwork] = useState('TRC20')
  const live = conn.mode === 'live'
  const address = useDepositAddress(conn.connectionId, coin, network, exchange && live)

  if (conn.venue === 'hyperliquid')
    return live ? (
      <Outside
        conn={conn}
        lines={[
          'Send USDC on Arbitrum',
          `From this wallet, ${short(conn.accountRef)}, on Hyperliquid’s page`,
        ]}
        href="https://app.hyperliquid.xyz/portfolio"
        action="Deposit on Hyperliquid"
      />
    ) : (
      <Outside
        conn={conn}
        lines={[
          'Claim Testnet USDC',
          'Hyperliquid’s faucet gives this wallet test money once it has a Mainnet deposit',
        ]}
        href="https://app.hyperliquid-testnet.xyz/drip"
        action="Open the faucet"
      />
    )

  if (!live || !exchange)
    return (
      <Outside
        conn={conn}
        lines={
          live
            ? [`Deposit in the ${name} app`, 'This key can’t read deposit addresses']
            : [`${name} ${MODE_NAME[conn.mode]} has its own test money`, 'Nothing to deposit here']
        }
      />
    )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <SegmentedControl
          options={['USDT', 'USDC']}
          value={coin}
          onChange={(v) => setCoin(v as 'USDT' | 'USDC')}
          size="sm"
          label="Coin to deposit"
        />
        <ChoiceMenu label="Network" lead="on" value={network} options={NETWORKS} onChange={setNetwork} />
      </div>

      <div className="flex flex-col items-center gap-4 rounded-xl bg-raised p-5 ring-1 ring-hairline ring-inset">
        {address.isPending ? (
          <div className="grid size-44 place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-ink" aria-hidden />
          </div>
        ) : address.isError || !address.data ? (
          <p className="py-10 text-center text-sm text-body">
            {address.error instanceof ApiError ? address.error.message : `${name} gave no address`}
          </p>
        ) : (
          <>
            <BrandQR
              value={address.data.address}
              label={`${coin} deposit address on ${name}`}
              className="size-44"
            />
            <div className="flex w-full flex-col items-center gap-1 text-center">
              <p className="num w-full text-sm break-all text-ink">{address.data.address}</p>
              {address.data.tag && (
                <p className="num text-sm font-semibold text-ink">Memo {address.data.tag}</p>
              )}
            </div>
            <CopyButton text={address.data.address} label="Copy address" size="sm" />
          </>
        )}
      </div>

      <p className="flex items-start gap-2 px-1 text-sm text-muted-ink">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
        Only {coin} on {NETWORKS.find((n) => n.value === network)?.label}. Anything else can be lost.
      </p>
    </div>
  )
}
