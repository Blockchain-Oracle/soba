'use client'

import type { PortfolioConnection } from '@soba/core'
import { VENUES } from '@soba/core'
import { ExternalLink, Loader2, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { BrandQR } from '@/components/kit/qr'
import { buttonClasses } from '@/components/ui/button'
import { ChoiceMenu } from '@/components/ui/choice-menu'
import { CopyButton } from '@/components/ui/copy-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { ApiError } from '@/lib/api'
import { useBetDeposit, useDepositAddress } from '@/lib/queries'

/**
 * Where money comes in, by kind of app (`36-money-readiness.md` §4): an
 * exchange's own deposit address, Polymarket's bridge, a wallet's address, or
 * Hyperliquid's own page (its deposits must come from the connected wallet).
 * Each shows its network as a heading and one warning line.
 */

/** Networks an exchange deposit address can be read for (CCXT's shared names) and what people call them. */
const NETWORKS = [
  { value: 'TRC20', label: 'Tron' },
  { value: 'ERC20', label: 'Ethereum' },
  { value: 'ARB', label: 'Arbitrum' },
  { value: 'SOL', label: 'Solana' },
  { value: 'BEP20', label: 'BNB Chain' },
]

/** The coins Polymarket's bridge is offered in first; the rest stay out of the way. */
const BRIDGE_COINS = ['USDC', 'USDT', 'ETH', 'SOL', 'BTC'] as const

function Loading() {
  return (
    <div className="grid h-60 place-items-center">
      <Loader2 className="size-5 animate-spin text-muted-ink" aria-hidden />
    </div>
  )
}

/** The QR, the address and Copy, in one panel. */
function AddressPanel({ address, label, memo }: { address: string; label: string; memo?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl bg-raised p-5 ring-1 ring-hairline ring-inset">
      <BrandQR value={address} label={label} className="size-44" />
      <div className="flex w-full flex-col items-center gap-1 text-center">
        <p className="num w-full text-sm break-all text-ink">{address}</p>
        {memo && <p className="num text-sm font-semibold text-ink">Memo {memo}</p>}
      </div>
      <CopyButton text={address} label="Copy address" size="sm" />
    </div>
  )
}

/** One line of warning under every address: what goes where, and that anything else is lost. */
function Warning({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-2 px-1 text-sm text-muted-ink">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

export function ExchangeAddress({ connectionId, venue }: { connectionId: string; venue: string }) {
  const name = VENUES[venue as keyof typeof VENUES]?.name ?? venue
  const [coin, setCoin] = useState<'USDT' | 'USDC'>('USDT')
  const [network, setNetwork] = useState('TRC20')
  const address = useDepositAddress(connectionId, coin, network, true)
  const where = NETWORKS.find((n) => n.value === network)?.label ?? network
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
      {address.isPending ? (
        <Loading />
      ) : address.isError || !address.data ? (
        <p className="py-10 text-center text-sm text-body">
          {address.error instanceof ApiError ? address.error.message : `${name} gave no address`}
        </p>
      ) : (
        <AddressPanel
          address={address.data.address}
          label={`${coin} deposit address on ${name}`}
          memo={address.data.tag}
        />
      )}
      <Warning>{`Only ${coin} on ${where}. Anything else can be lost.`}</Warning>
    </div>
  )
}

export function PolymarketAddress({ connectionId }: { connectionId: string }) {
  const deposit = useBetDeposit(connectionId)
  const assets = deposit.data?.assets ?? []
  const coins = BRIDGE_COINS.filter((c) => assets.some((a) => a.symbol === c))
  const [coin, setCoin] = useState<string>('USDC')
  const chains = useMemo(() => assets.filter((a) => a.symbol === coin), [assets, coin])
  const [chainId, setChainId] = useState<string>('137')
  const asset = chains.find((a) => a.chainId === chainId) ?? chains[0]
  const address = asset ? deposit.data?.addresses[asset.kind] : undefined
  if (deposit.isPending) return <Loading />
  if (deposit.isError || !deposit.data)
    return (
      <p className="py-10 text-center text-sm text-body">
        {deposit.error instanceof ApiError ? deposit.error.message : 'Polymarket gave no address'}
      </p>
    )
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          options={coins.map((c) => ({ value: c, label: c, icon: <AssetIcon symbol={c} size="xs" /> }))}
          value={coin}
          onChange={(v) => {
            setCoin(v)
            const first = assets.find((a) => a.symbol === v)
            if (first && !assets.some((a) => a.symbol === v && a.chainId === chainId))
              setChainId(first.chainId)
          }}
          size="sm"
          label="Coin to send"
        />
        {chains.length > 1 && (
          <ChoiceMenu
            label="Network"
            lead="on"
            value={asset?.chainId ?? ''}
            options={chains.map((a) => ({ value: a.chainId, label: a.chain }))}
            onChange={setChainId}
          />
        )}
      </div>
      {address && asset ? (
        <AddressPanel address={address} label={`${coin} on ${asset.chain} deposit address`} />
      ) : (
        <p className="py-10 text-center text-sm text-body">No address for {coin} right now</p>
      )}
      {asset && (
        <Warning>
          {`Only ${coin} on ${asset.chain}${asset.minUsd ? `, at least $${asset.minUsd}` : ''}. Polymarket turns it into dollars to bet with in a few minutes. Anything else can be lost.`}
        </Warning>
      )}
    </div>
  )
}

export function WalletAddress({ connection }: { connection: PortfolioConnection | undefined }) {
  const receive = connection?.receive
  if (!receive)
    return (
      <p className="py-10 text-center text-sm text-body">No address yet. Finish connecting the wallet.</p>
    )
  return (
    <div className="flex flex-col gap-4">
      <AddressPanel address={receive.address} label={`${VENUES[connection.venue].name} address`} />
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        <span className="text-sm text-muted-ink">Works on</span>
        {receive.networks.map((n) => (
          <span key={n.key} className="rounded-full bg-control px-2.5 py-0.5 text-xs font-medium text-body">
            {n.name}
          </span>
        ))}
      </div>
      <Warning>Only send on these networks. Anything else can be lost.</Warning>
    </div>
  )
}

/** Hyperliquid credits the wallet a deposit comes from: it must be this one, at least 5 USDC, on Arbitrum. */
export function HyperliquidDeposit({ from, minUsd, url }: { from?: string; minUsd?: number; url: string }) {
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3 rounded-xl bg-raised p-5 ring-1 ring-hairline ring-inset">
        {[
          'Open Hyperliquid with this wallet',
          'Deposit USDC from Arbitrum',
          'It shows here in about a minute',
        ].map((step, i) => (
          <li key={step} className="flex items-start gap-3 text-sm text-body">
            <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-control text-xs text-ink">
              {i + 1}
            </span>
            {step}
          </li>
        ))}
        {from && (
          <li className="flex flex-wrap items-center gap-2 pl-9 text-xs text-muted-ink">
            From <span className="num break-all text-body">{from}</span>
          </li>
        )}
      </ol>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className={buttonClasses('secondary', 'md', 'self-start')}
      >
        Open Hyperliquid
        <ExternalLink className="size-3.5" aria-hidden />
      </a>
      <Warning>
        {`At least ${minUsd ?? 5} USDC, from this wallet only. Less is lost, and money sent from an exchange lands on the exchange's address.`}
      </Warning>
    </div>
  )
}
