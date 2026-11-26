'use client'

import { Loader2, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { BrandQR } from '@/components/kit/qr'
import { ChoiceMenu } from '@/components/ui/choice-menu'
import { CopyButton } from '@/components/ui/copy-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { ApiError } from '@/lib/api'
import { useBetDeposit } from '@/lib/queries'

/** The coins offered first; the rest of the Bridge's list stays out of the way. */
const COINS = ['USDC', 'USDT', 'ETH', 'SOL', 'BTC'] as const

/**
 * Funding a Polymarket account: pick a coin and the chain it's on, and send it
 * to this account's own Bridge address (its QR and Copy). Polymarket turns
 * whatever arrives into pUSD, the dollars bets are paid in.
 */
export function BetDeposit({ connectionId }: { connectionId: string }) {
  const deposit = useBetDeposit(connectionId)
  const assets = deposit.data?.assets ?? []
  const coins = COINS.filter((c) => assets.some((a) => a.symbol === c))
  const [coin, setCoin] = useState<string>('USDC')
  const chains = useMemo(() => assets.filter((a) => a.symbol === coin), [assets, coin])
  const [chainId, setChainId] = useState<string>('137')
  const asset = chains.find((a) => a.chainId === chainId) ?? chains[0]
  const address = asset ? deposit.data?.addresses[asset.kind] : undefined

  if (deposit.isPending)
    return (
      <div className="grid h-64 place-items-center">
        <Loader2 className="size-5 animate-spin text-muted-ink" aria-hidden />
      </div>
    )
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

      <div className="flex flex-col items-center gap-4 rounded-xl bg-raised p-5 ring-1 ring-hairline ring-inset">
        {address && asset ? (
          <>
            <BrandQR
              value={address}
              label={`${coin} on ${asset.chain} deposit address`}
              className="size-44"
            />
            <p className="num w-full text-center text-sm break-all text-ink">{address}</p>
            <CopyButton text={address} label="Copy address" size="sm" />
          </>
        ) : (
          <p className="py-10 text-center text-sm text-body">No address for {coin} right now</p>
        )}
      </div>

      {asset && (
        <p className="flex items-start gap-2 px-1 text-sm text-muted-ink">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          <span>
            Only {coin} on {asset.chain}
            {asset.minUsd ? `, at least $${asset.minUsd}` : ''}. Polymarket turns it into dollars for betting
            in a few minutes. Anything else can be lost.
          </span>
        </p>
      )}
    </div>
  )
}
