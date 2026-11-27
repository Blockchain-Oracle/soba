'use client'

import { ArrowLeftRight } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useMe, usePortfolio, useSpotPrice } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { type SpotConnection, type SwapDirection, swapVenue } from './coins'
import { GlassesSwapCard } from './glasses-swap-card'
import { PairCard } from './pair-card'
import { SpotTable } from './spot-table'
import { type MoveDraft, type RailTab, SwapCard } from './swap-card'

/** Logins with spot swaps, Hyperliquid first, wallets last (the same order as the lens). */
function swappers(connections: SpotConnection[]): SpotConnection[] {
  const rank = (c: SpotConnection) => (c.venue === 'hyperliquid' ? 0 : c.spot.networks ? 2 : 1)
  return connections.filter((c) => Boolean(c.spot)).sort((a, b) => rank(a) - rank(b))
}

/**
 * Swap (Cryven's layout in Zentra's frame): the coin, its price and line on
 * the left with what you hold under it; the swap card in the rail with its
 * other jobs as tabs (Move and Deposit, or a wallet's Send and Receive). A
 * wallet also picks its network. On a phone the card comes first, so the one
 * job of the page is on screen without scrolling.
 */
export function SwapPage() {
  return <WalletPanel />
}

/**
 * Spot, swap, move, deposit and send for one app (its Wallet tab) or, with no
 * app given, any app that can swap (the Swap page until it folds into each
 * app's page).
 */
export function WalletPanel({ connectionId }: { connectionId?: string }) {
  const portfolio = usePortfolio('me')
  const mode = useMe().data?.viewMode
  const all = swappers((portfolio.data?.connections ?? []) as SpotConnection[])
  const list = connectionId ? all.filter((c) => c.connectionId === connectionId) : all
  const [picked, setPicked] = useState<string | null>(null)
  const conn = list.find((c) => c.connectionId === picked) ?? list[0] ?? null
  const [networkPick, setNetworkPick] = useState<string | null>(null)
  const [coinPick, setCoinPick] = useState<string | null>(null)
  const [direction, setDirection] = useState<SwapDirection>('buy')
  const [amount, setAmount] = useState('')
  const [tab, setTab] = useState<RailTab>('swap')
  const [move, setMove] = useState<MoveDraft>({ to: 'spot', amount: '' })
  const [reviewing, setReviewing] = useState(false)
  const rail = useRef<HTMLDivElement>(null)
  // The balances sit under the card on a phone: bring the card back into view when they load it.
  const showCard = () => {
    const card = rail.current
    if (!card) return
    const { top } = card.getBoundingClientRect()
    if (top < 0 || top > window.innerHeight * 0.4)
      card.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      })
  }

  const venue = conn ? swapVenue(conn, networkPick) : null
  const coin = venue
    ? coinPick && venue.coins.includes(coinPick)
      ? coinPick
      : (venue.coins[0] ?? null)
    : null
  const price = useSpotPrice(
    venue && !venue.off ? (conn?.connectionId ?? null) : null,
    coin,
    venue?.network?.key ?? null,
  )

  if (portfolio.isPending)
    return (
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Skeleton className="h-[460px] rounded-xl max-lg:order-2" />
        <Skeleton className="h-[480px] rounded-2xl" />
      </div>
    )

  if (!conn || !venue)
    return (
      <>
        <h1 className="sr-only">Swap</h1>
        <Card>
          <EmptyState
            icon={ArrowLeftRight}
            title={
              connectionId
                ? 'This app can’t swap from Sōba yet'
                : `No app can swap on ${MODE_NAME[mode ?? 'live']} yet`
            }
            body={
              connectionId
                ? 'Its login can only read, or its key has no spot trading. Its Settings tab says how to turn it on.'
                : 'Connect Hyperliquid, an exchange key with spot on, or a wallet. Or switch to the other world at the top.'
            }
            action={
              <Link href={ROUTES.connect} className={buttonClasses('primary', 'sm')}>
                Open Apps
              </Link>
            }
          />
        </Card>
      </>
    )

  const reset = () => {
    setAmount('')
    setMove({ to: 'spot', amount: '' })
  }
  const pickCoin = (c: string) => {
    setCoinPick(c)
    setAmount('')
  }

  return (
    <>
      <h1 className="sr-only">Swap{coin ? ` ${coin}` : ''}</h1>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-5 max-lg:order-2">
          <PairCard
            venue={venue}
            connections={list}
            onPickConnection={(id) => {
              setPicked(id)
              setNetworkPick(null)
              reset()
            }}
            onPickNetwork={(key) => {
              setNetworkPick(key)
              reset()
            }}
            coin={coin}
            onCoin={pickCoin}
            price={venue.wallet ? null : (price.data ?? null)}
          />
          <SpotTable
            venue={venue}
            onPick={(asset, d) => {
              if (asset !== venue.quote) setCoinPick(asset)
              setDirection(d)
              setAmount('')
              setTab('swap')
              showCard()
            }}
            onMove={() => {
              setMove({ to: 'spot', amount: '' })
              setTab('move')
              showCard()
            }}
          />
        </div>
        <div ref={rail} className="flex scroll-mt-20 flex-col gap-5 lg:sticky lg:top-20">
          <SwapCard
            venue={venue}
            coin={coin}
            onCoin={pickCoin}
            direction={direction}
            onDirection={setDirection}
            amount={amount}
            onAmount={setAmount}
            tab={tab}
            onTab={setTab}
            move={move}
            onMove={setMove}
            price={price.data ?? null}
            priceFailed={price.isError}
            onReviewing={setReviewing}
          />
          {!reviewing && <GlassesSwapCard venue={venue} />}
        </div>
      </div>
    </>
  )
}
