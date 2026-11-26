'use client'

import { type TicketView, type TradeReceipt, VENUES } from '@soba/core'
import { ClipboardPaste, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { BrandQR } from '@/components/kit/qr'
import { type Choice, ChoiceMenu } from '@/components/ui/choice-menu'
import { CopyButton } from '@/components/ui/copy-button'
import { ApiError } from '@/lib/api'
import { usePrepareTrade } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { iconOf, qty, type SwapVenue } from './coins'
import {
  AmountInput,
  Balance,
  type Leg,
  OffNote,
  pill,
  Refusal,
  SubmitButton,
  submitLabel,
  Well,
} from './swap-parts'

/**
 * A wallet's other two tabs: Send (to any address, read back and approved in
 * the wallet, like a send from the glasses) and Receive (the wallet's own
 * address as a QR, with the networks it works on).
 */

const short = (address: string) =>
  address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address

/** What a typed address looks like for this wallet's family, before the server checks it properly. */
function looksLike(address: string, ton: boolean): boolean {
  const a = address.trim()
  return ton ? /^(?:[EUk0]Q[A-Za-z0-9_-]{46}|-?\d:[0-9a-fA-F]{64})$/.test(a) : /^0x[0-9a-fA-F]{40}$/.test(a)
}

/** What's typed on Send, kept by the card so going back from the read-back keeps it. */
export interface SendDraft {
  network: string
  asset: string
  amount: string
  to: string
}

export const EMPTY_SEND: SendDraft = { network: '', asset: '', amount: '', to: '' }

export function SendForm({
  venue,
  draft,
  onDraft,
  onReview,
}: {
  venue: SwapVenue
  draft: SendDraft
  onDraft: (d: SendDraft) => void
  onReview: (ticket: TicketView, pay: Leg, get: Leg) => void
}) {
  const { conn } = venue
  const ton = conn.venue === 'gram'
  const networks = conn.receive?.networks ?? []
  const network = networks.find((n) => n.key === (draft.network || venue.network?.key)) ?? networks[0]
  const coin = network?.coins.includes(draft.asset) ? draft.asset : (network?.coins[0] ?? '')
  const { amount, to } = draft
  const setNetworkKey = (key: string) => onDraft({ ...draft, network: key, amount: '' })
  const setAsset = (asset: string) => onDraft({ ...draft, asset, amount: '' })
  const setAmount = (value: string) => onDraft({ ...draft, amount: value })
  const setTo = (value: string) => onDraft({ ...draft, to: value })
  const [refusal, setRefusal] = useState<TradeReceipt | null>(null)
  const prepare = usePrepareTrade()

  if (!network) return <OffNote lines={['No network to send on', 'Reconnect the wallet and allow one']} />

  const balance = conn.holdings.find((h) => h.asset === coin && h.network === network.name)?.amount ?? 0
  const n = Number(amount) || 0
  const own = to.trim().toLowerCase() === conn.accountRef.toLowerCase()
  const submit = submitLabel(
    [
      [n === 0, 'Enter an amount'],
      [n > balance * 1.000001, `Not enough ${coin} on ${network.name}`],
      [to.trim() === '', 'Paste an address'],
      [!looksLike(to, ton), ton ? 'That isn’t a TON address' : 'That isn’t an address'],
      [own, 'That’s this wallet'],
    ],
    `Review send`,
  )
  const clear = () => setRefusal(null)

  const review = () => {
    if (!submit.ready) return
    clear()
    prepare.mutate(
      {
        kind: 'send',
        connectionId: conn.connectionId,
        network: network.key,
        asset: coin,
        to: to.trim(),
        amount: n,
      },
      {
        onSuccess: (out) =>
          'ticket' in out
            ? onReview(
                out.ticket,
                { amount: n, symbol: coin },
                { amount: n, symbol: coin, place: `To ${short(to.trim())}` },
              )
            : setRefusal(out.receipt),
        onError: (err) =>
          setRefusal({
            ok: false,
            title: VENUES[conn.venue].name,
            headline: err instanceof ApiError ? err.message : 'Couldn’t check that send',
          }),
      },
    )
  }

  const coinChoices: Choice[] = network.coins.map((c) => ({ value: c, label: c }))
  return (
    <div className="flex flex-col gap-3">
      <Well
        label="You send"
        aside={
          <Balance
            text={`${qty(balance)} ${coin}`}
            onMax={
              balance > 0
                ? () => {
                    setAmount(String(Number(balance.toFixed(6))))
                    clear()
                  }
                : undefined
            }
          />
        }
        footer={networks.length > 1 ? null : `on ${network.name}`}
      >
        <AmountInput
          value={amount}
          onChange={(v) => {
            setAmount(v)
            clear()
          }}
          label={`${coin} to send`}
          decimals={coin === 'USDC' || coin === 'USDT' ? 2 : 6}
        />
        {network.coins.length > 1 ? (
          <ChoiceMenu
            label="Coin"
            value={coin}
            options={coinChoices}
            onChange={(v) => {
              setAsset(v)
              clear()
            }}
            className={cn(pill, 'h-auto gap-2 bg-surface pr-2.5 hover:bg-control')}
          />
        ) : (
          <span className={pill}>
            <AssetIcon symbol={iconOf(coin)} size="sm" />
            {coin}
          </span>
        )}
      </Well>

      {networks.length > 1 && (
        <div className="flex items-center justify-between gap-3 px-1 text-sm">
          <span className="text-muted-ink">Network</span>
          <ChoiceMenu
            label="Network"
            value={network.key}
            options={networks.map((n) => ({ value: n.key, label: n.name }))}
            onChange={(v) => {
              setNetworkKey(v)
              clear()
            }}
          />
        </div>
      )}

      <label className="flex flex-col gap-1.5 rounded-xl bg-raised px-4 py-3 ring-1 ring-hairline ring-inset focus-within:ring-2 focus-within:ring-accent/40">
        <span className="text-sm text-muted-ink">To</span>
        <span className="flex items-center gap-2">
          <input
            value={to}
            onChange={(e) => {
              setTo(e.target.value)
              clear()
            }}
            placeholder={ton ? 'UQ… address' : '0x… address'}
            spellCheck={false}
            autoComplete="off"
            aria-label="Address to send to"
            className="num w-full min-w-0 bg-transparent text-md text-ink outline-none placeholder:text-faint"
          />
          <button
            type="button"
            onClick={() =>
              navigator.clipboard
                ?.readText()
                .then((text) => {
                  setTo(text.trim())
                  clear()
                })
                .catch(() => {})
            }
            className="flex shrink-0 items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-accent-ink shadow-xs ring-1 ring-hairline hover:bg-accent-soft"
          >
            <ClipboardPaste className="size-3.5" aria-hidden />
            Paste
          </button>
        </span>
      </label>

      <p className="flex items-center gap-2 px-1 text-sm text-muted-ink">
        <ShieldCheck className="size-4 shrink-0 text-up" aria-hidden />
        You approve it in {VENUES[conn.venue].name}
      </p>

      {refusal && <Refusal receipt={refusal} />}

      <SubmitButton label={submit.label} ready={submit.ready} pending={prepare.isPending} onClick={review} />
    </div>
  )
}

export function ReceivePanel({ venue }: { venue: SwapVenue }) {
  const receive = venue.conn.receive
  if (!receive) return <OffNote lines={['No address yet', 'Finish connecting the wallet in Apps']} />
  const names = receive.networks.map((n) => n.name)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-4 rounded-xl bg-raised p-5 ring-1 ring-hairline ring-inset">
        <BrandQR
          value={receive.address}
          label={`${VENUES[venue.conn.venue].name} address`}
          className="size-44"
        />
        <p className="num w-full text-center text-sm break-all text-ink">{receive.address}</p>
        <CopyButton text={receive.address} label="Copy address" size="sm" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        <span className="text-sm text-muted-ink">Works on</span>
        {names.map((name) => (
          <span key={name} className="rounded-full bg-control px-2.5 py-0.5 text-xs font-medium text-body">
            {name}
          </span>
        ))}
      </div>
      <p className="flex items-start gap-2 px-1 text-sm text-muted-ink">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
        Only send on these networks. Anything else can be lost.
      </p>
    </div>
  )
}
