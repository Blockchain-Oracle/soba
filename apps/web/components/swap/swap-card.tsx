'use client'

import { SWAP, type TicketView, type TradeReceipt, VENUES } from '@soba/core'
import { ChevronDown, Mic, ShieldCheck } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AssetIcon } from '@/components/kit/asset-icon'
import { Money } from '@/components/kit/money'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { ApiError } from '@/lib/api'
import { coinPrice } from '@/lib/format'
import { loginStatus } from '@/lib/graph'
import { usePrepareTrade } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { CoinPicker } from './coin-picker'
import { dollars, iconOf, perpsName, qty, type SwapDirection, type SwapVenue, showAmount } from './coins'
import { DepositPanel } from './deposit-panel'
import {
  AmountInput,
  AmountOut,
  Balance,
  Done,
  EASE,
  Flip,
  type Leg,
  OffNote,
  pill,
  Refusal,
  Review,
  type Stage,
  SubmitButton,
  submitLabel,
  Well,
} from './swap-parts'
import { EMPTY_SEND, ReceivePanel, type SendDraft, SendForm } from './wallet-panels'

/**
 * The swap card in the rail (Zentra's Buy · Sell · Swap · Convert widget):
 * one card, its jobs as tabs. Hyperliquid and exchanges: Swap, Move (spot ↔
 * perps) and Deposit. Wallets: Swap, Send and Receive, each approved in the
 * wallet. A swap is "you pay" over "you get" with a flip on the seam (ssych
 * ui's Swap Ticket, 21st.dev #27122), Half and Max on the balance
 * (ravikatiyar's Swap Card, #7804) and the rate with its details folded under
 * it (BeUI Multi-chain Swap, #16251). Review shows the server's read-back on
 * the lens, exactly as the glasses would; nothing runs until Confirm.
 */

export type RailTab = 'swap' | 'move' | 'deposit' | 'send' | 'receive'
export interface MoveDraft {
  to: 'spot' | 'perps'
  amount: string
}

// ── Swap ─────────────────────────────────────────────────────────────────────

function SwapForm({
  venue,
  coin,
  onCoin,
  direction,
  onDirection,
  amount,
  onAmount,
  price,
  priceFailed,
  onMoveToSpot,
  onReview,
}: {
  venue: SwapVenue
  coin: string
  onCoin: (coin: string) => void
  direction: SwapDirection
  onDirection: (d: SwapDirection) => void
  amount: string
  onAmount: (v: string) => void
  price: number | null
  priceFailed: boolean
  onMoveToSpot: (amount: string) => void
  onReview: (ticket: TicketView, pay: Leg, get: Leg) => void
}) {
  const { conn, quote, coins, holdings, network, wallet } = venue
  const prepare = usePrepareTrade()
  const [turns, setTurns] = useState(0)
  const [details, setDetails] = useState(false)
  const [refusal, setRefusal] = useState<TradeReceipt | null>(null)

  const held = (asset: string) => holdings.find((h) => h.asset === asset)
  const buying = direction === 'buy'
  const pay = buying ? quote : coin
  const get = buying ? coin : quote
  const payBalance = held(pay)?.amount ?? 0
  const n = Number(amount) || 0
  const payUsd = buying ? n : price === null ? null : n * price
  const getAmount = price === null || n === 0 ? null : buying ? n / price : n * price
  const canMove = conn.can.includes('move')
  const onPerps = conn.freeUsd ?? 0
  // Spot holds no quote coin but perps does: say where the money is and offer the move.
  const nudge = buying && canMove && payBalance < SWAP.minUsd && onPerps >= SWAP.minUsd
  const where = wallet ? (network?.name ?? 'this network') : 'spot'
  // Base Sepolia has no Uniswap approval proxy: only its own coin sells there.
  const nativeOnly = Boolean(network?.nativeOnly && buying)

  const submit = submitLabel(
    [
      [Boolean(loginStatus(conn)?.copy), loginStatus(conn)?.copy ?? ''],
      [nativeOnly, `On ${network?.name}, only ${coin} sells`],
      [n === 0, 'Enter an amount'],
      [n > payBalance * 1.0001, `Not enough ${pay} on ${where}`],
      [payUsd === null, priceFailed ? `No ${coin} price right now` : 'Reading the price…'],
      [(payUsd ?? 0) < SWAP.minUsd, `At least $${SWAP.minUsd}`],
    ],
    `${buying ? 'Buy' : 'Sell'} ${coin}`,
  )

  const flip = () => {
    if (getAmount !== null) onAmount(String(Number(getAmount.toFixed(buying ? 6 : 2))))
    onDirection(buying ? 'sell' : 'buy')
    setTurns((t) => t + 1)
    setRefusal(null)
  }

  const review = () => {
    if (!submit.ready || payUsd === null || getAmount === null) return
    setRefusal(null)
    prepare.mutate(
      {
        kind: 'swap',
        connectionId: conn.connectionId,
        sell: pay,
        buy: get,
        amountUsd: Math.floor(payUsd * 100) / 100,
        ...(network ? { network: network.key } : {}),
      },
      {
        onSuccess: (out) =>
          'ticket' in out
            ? onReview(out.ticket, { amount: n, symbol: pay }, { amount: getAmount, symbol: get })
            : setRefusal(out.receipt),
        onError: (err) =>
          setRefusal({
            ok: false,
            title: VENUES[conn.venue].name,
            headline: err instanceof ApiError ? err.message : 'Couldn’t check that swap',
          }),
      },
    )
  }

  const coinPill = (side: string) =>
    coins.length > 1 ? (
      <CoinPicker coins={coins} holdings={holdings} value={coin} onPick={onCoin}>
        <button
          type="button"
          aria-label={`${side}: ${coin}. Pick another coin`}
          className={cn(pill, 'pr-2.5 transition-colors hover:bg-control')}
        >
          <AssetIcon symbol={iconOf(coin)} size="sm" />
          {coin}
          <ChevronDown className="size-4 text-muted-ink" aria-hidden />
        </button>
      </CoinPicker>
    ) : (
      <span className={pill}>
        <AssetIcon symbol={iconOf(coin)} size="sm" />
        {coin}
      </span>
    )
  const quotePill = (
    <span className={pill}>
      <AssetIcon symbol={quote} size="sm" />
      {quote}
    </span>
  )

  const worst = price === null ? null : buying ? price * 1.01 : price * 0.99
  const sayAmount = n > 0 && buying ? `$${showAmount(String(Math.round(n)))}` : buying ? '$25' : 'half my'
  const rows: [string, string][] = wallet
    ? [
        ['Route', venue.source],
        ['Most it can slip', network?.key === 'ton' ? '1%' : '0.5%'],
        [
          `${VENUES[conn.venue].name} asks`,
          // A token sale needs its approval first; selling the network's own coin doesn't (TON never does).
          network?.key === 'ton' || pay === network?.coins[0] ? 'Once' : 'Twice: allow, then swap',
        ],
        ['Sōba', 'Never holds your keys'],
      ]
    : [
        ['Price from', `${venue.source} · ${MODE_NAME[conn.mode]}`],
        conn.venue === 'hyperliquid'
          ? [
              buying ? 'Pays at most' : 'Sells for at least',
              worst === null ? '—' : `${coinPrice(worst)} a ${coin}`,
            ]
          : ['Order', 'Market, fills at once'],
        ['Smallest swap', `$${SWAP.minUsd}`],
        ['Sōba’s key', 'Trades only, can’t withdraw'],
      ]

  return (
    <div className="flex flex-col gap-3">
      <div className="relative flex flex-col gap-1">
        <Well
          label="You pay"
          aside={
            <Balance
              text={`${qty(payBalance)} ${pay}`}
              onHalf={
                payBalance > 0 ? () => onAmount(String(Number((payBalance / 2).toFixed(6)))) : undefined
              }
              onMax={payBalance > 0 ? () => onAmount(String(Number(payBalance.toFixed(6)))) : undefined}
            />
          }
          footer={payUsd === null || n === 0 ? null : dollars(payUsd)}
        >
          <AmountInput
            value={amount}
            onChange={(v) => {
              onAmount(v)
              setRefusal(null)
            }}
            label={`${pay} to pay`}
            decimals={buying ? 2 : 6}
          />
          {buying ? quotePill : coinPill('You pay')}
        </Well>
        <Flip
          onClick={flip}
          turns={turns}
          label={buying ? `Switch to selling ${coin}` : `Switch to buying ${coin}`}
        />
        <Well
          label="You get"
          aside={<span className="num truncate">{`${qty(held(get)?.amount ?? 0)} ${get}`}</span>}
          footer={getAmount === null ? null : dollars(buying ? (payUsd ?? 0) : getAmount)}
        >
          <AmountOut text={getAmount === null ? null : `≈${qty(getAmount)}`} label={`${get} you get`} />
          {buying ? coinPill('You get') : quotePill}
        </Well>
      </div>

      <div className="px-1">
        <button
          type="button"
          onClick={() => setDetails((d) => !d)}
          aria-expanded={details}
          className="flex w-full items-center justify-between gap-3 py-0.5 text-sm"
        >
          <span className="num truncate text-body">
            {price === null
              ? priceFailed
                ? `No ${coin} price right now`
                : 'Reading the price…'
              : `1 ${coin} = ${coinPrice(price)}${quote === 'USDC' || quote === 'USDT' ? '' : ` ${quote}`}`}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-muted-ink">
            Details
            <ChevronDown className={cn('size-4 transition-transform', details && 'rotate-180')} aria-hidden />
          </span>
        </button>
        <AnimatePresence initial={false}>
          {details && (
            <motion.dl
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="mt-2 flex flex-col gap-2 border-t border-hairline pt-2.5 text-sm">
                {rows.map(([term, value]) => (
                  <div key={term} className="flex items-center justify-between gap-3">
                    <dt className="shrink-0 text-muted-ink">{term}</dt>
                    <dd className="num truncate text-right font-medium text-ink">{value}</dd>
                  </div>
                ))}
              </div>
            </motion.dl>
          )}
        </AnimatePresence>
      </div>

      {nudge && (
        <div className="flex items-center gap-3 rounded-lg bg-accent-soft py-2 pr-2 pl-3.5">
          <p className="min-w-0 flex-1 text-sm text-ink">
            Your{' '}
            <span className="num font-semibold">
              <Money value={onPerps} />
            </span>{' '}
            is on {perpsName(conn).toLowerCase()}
          </p>
          <Button size="sm" variant="secondary" onClick={() => onMoveToSpot(n > 0 ? amount : '')}>
            Move to spot
          </Button>
        </div>
      )}

      {refusal && <Refusal receipt={refusal} />}

      <SubmitButton label={submit.label} ready={submit.ready} pending={prepare.isPending} onClick={review} />

      <p className="flex items-center justify-center gap-1.5 text-xs text-muted-ink">
        <Mic className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">
          On your glasses, say “swap {sayAmount} {buying ? `${quote} to ${coin}` : `${coin} to ${quote}`}”
        </span>
      </p>
    </div>
  )
}

// ── Move ─────────────────────────────────────────────────────────────────────

function AccountPill({ name }: { name: string }) {
  return (
    <span className={cn(pill, 'pl-3')}>
      <span aria-hidden className={cn('size-2 rounded-full', name === 'Spot' ? 'bg-accent' : 'bg-status')} />
      {name}
    </span>
  )
}

function MoveForm({
  venue,
  draft,
  onDraft,
  onReview,
}: {
  venue: SwapVenue
  draft: MoveDraft
  onDraft: (d: MoveDraft) => void
  onReview: (ticket: TicketView, pay: Leg, get: Leg) => void
}) {
  const { conn, quote, holdings } = venue
  const prepare = usePrepareTrade()
  const [turns, setTurns] = useState(0)
  const [refusal, setRefusal] = useState<TradeReceipt | null>(null)
  const perps = perpsName(conn)
  const spotQuote = holdings.find((h) => h.asset === quote)?.amount ?? 0
  const perpsFree = conn.freeUsd ?? 0
  const toSpot = draft.to === 'spot'
  const available = toSpot ? perpsFree : spotQuote
  const after = toSpot ? spotQuote : perpsFree
  const n = Number(draft.amount) || 0
  const from = toSpot ? perps : 'Spot'
  const to = toSpot ? 'Spot' : perps
  const set = (amount: string) => {
    onDraft({ ...draft, amount })
    setRefusal(null)
  }
  const floor2 = (v: number) => String(Math.floor(v * 100) / 100)

  const submit = submitLabel(
    [
      [Boolean(loginStatus(conn)?.copy), loginStatus(conn)?.copy ?? ''],
      [n === 0, 'Enter an amount'],
      [n > available + 0.005, `Only ${dollars(available)} on ${from.toLowerCase()}`],
      [n < SWAP.minUsd, `At least $${SWAP.minUsd}`],
    ],
    `Move ${dollars(n)} to ${to.toLowerCase()}`,
  )

  const review = () => {
    if (!submit.ready) return
    setRefusal(null)
    const amountUsd = Math.floor(n * 100) / 100
    prepare.mutate(
      { kind: 'transfer', connectionId: conn.connectionId, to: draft.to, amountUsd },
      {
        onSuccess: (out) =>
          'ticket' in out
            ? onReview(
                out.ticket,
                { amount: amountUsd, symbol: quote, place: from },
                { amount: amountUsd, symbol: quote, place: to },
              )
            : setRefusal(out.receipt),
        onError: (err) =>
          setRefusal({
            ok: false,
            title: VENUES[conn.venue].name,
            headline: err instanceof ApiError ? err.message : 'Couldn’t check that move',
          }),
      },
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative flex flex-col gap-1">
        <Well
          label="From"
          aside={
            <Balance
              text={`${dollars(available)} free`}
              onHalf={available > 0 ? () => set(floor2(available / 2)) : undefined}
              onMax={available > 0 ? () => set(floor2(available)) : undefined}
            />
          }
          footer={quote}
        >
          <AmountInput
            value={draft.amount}
            onChange={set}
            label={`Dollars of ${quote} to move`}
            prefix="$"
            decimals={2}
          />
          <AccountPill name={from} />
        </Well>
        <Flip
          onClick={() => {
            onDraft({ to: toSpot ? 'perps' : 'spot', amount: draft.amount })
            setTurns((t) => t + 1)
            setRefusal(null)
          }}
          turns={turns}
          label={`Move the other way, to ${from.toLowerCase()}`}
        />
        <Well label="To" aside={<span className="num">{`${dollars(after)} now`}</span>} footer={quote}>
          <AmountOut
            text={n > 0 ? `$${showAmount(draft.amount)}` : null}
            empty="$0"
            label={`Dollars arriving on ${to}`}
          />
          <AccountPill name={to} />
        </Well>
      </div>

      <p className="flex items-center gap-2 px-1 text-sm text-muted-ink">
        <ShieldCheck className="size-4 shrink-0 text-up" aria-hidden />
        Never leaves your account
      </p>

      {refusal && <Refusal receipt={refusal} />}

      <SubmitButton label={submit.label} ready={submit.ready} pending={prepare.isPending} onClick={review} />
    </div>
  )
}

// ── The card ─────────────────────────────────────────────────────────────────

export function SwapCard({
  venue,
  coin,
  onCoin,
  direction,
  onDirection,
  amount,
  onAmount,
  tab,
  onTab,
  move,
  onMove,
  price,
  priceFailed,
  onReviewing,
  className,
}: {
  venue: SwapVenue
  coin: string | null
  onCoin: (coin: string) => void
  direction: SwapDirection
  onDirection: (d: SwapDirection) => void
  amount: string
  onAmount: (v: string) => void
  tab: RailTab
  onTab: (tab: RailTab) => void
  move: MoveDraft
  onMove: (d: MoveDraft) => void
  price: number | null
  priceFailed: boolean
  /** Told when a read-back is on screen, so the page can put away the other lens. */
  onReviewing?: (reviewing: boolean) => void
  className?: string
}) {
  const { conn, wallet } = venue
  const [stage, setStage] = useState<Stage>({ kind: 'form' })
  const [send, setSend] = useState<SendDraft>(EMPTY_SEND)
  useEffect(() => onReviewing?.(stage.kind === 'review'), [stage.kind, onReviewing])
  const canMove = conn.can.includes('move')
  const tabs: { value: RailTab; label: string }[] = wallet
    ? [
        { value: 'swap', label: 'Swap' },
        { value: 'send', label: 'Send' },
        { value: 'receive', label: 'Receive' },
      ]
    : [
        { value: 'swap', label: 'Swap' },
        ...(canMove ? [{ value: 'move' as const, label: 'Move' }] : []),
        { value: 'deposit', label: 'Deposit' },
      ]
  const shown: RailTab = tabs.some((t) => t.value === tab) ? tab : 'swap'
  const review = (what: 'swap' | 'move' | 'send') => (ticket: TicketView, pay: Leg, get: Leg) =>
    setStage({ kind: 'review', ticket, pay, get, what })

  // Another login, network or coin: whatever was being reviewed no longer applies.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on these changes only
  useEffect(() => setStage({ kind: 'form' }), [conn.connectionId, venue.network?.key, coin])
  // Another wallet: a typed send was meant for the old one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on this change only
  useEffect(() => setSend(EMPTY_SEND), [conn.connectionId])

  return (
    <section
      aria-label={wallet ? 'Swap, send or receive' : 'Swap, move or deposit'}
      className={cn('glow-ring relative flex flex-col gap-4 rounded-2xl bg-surface p-4', className)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={stage.kind === 'form' ? `form-${shown}` : stage.kind}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: EASE }}
          className="flex flex-col gap-4"
        >
          {stage.kind === 'review' ? (
            <Review
              stage={stage}
              onBack={() => setStage({ kind: 'form' })}
              onDone={(receipt) => {
                setStage({ ...stage, kind: 'done', receipt, at: Date.now() })
                if (receipt.ok && stage.what === 'swap') onAmount('')
                if (receipt.ok && stage.what === 'move') onMove({ ...move, amount: '' })
                if (receipt.ok && stage.what === 'send') setSend(EMPTY_SEND)
              }}
            />
          ) : stage.kind === 'done' ? (
            <Done
              stage={stage}
              wallet={wallet ? { connectionId: conn.connectionId, name: VENUES[conn.venue].name } : null}
              onAgain={() => setStage({ kind: 'form' })}
            />
          ) : (
            <>
              <SegmentedControl
                label={wallet ? 'Swap, send or receive' : 'Swap, move or deposit'}
                options={tabs}
                value={shown}
                onChange={(v) => onTab(v as RailTab)}
                equalWidth
                className="w-full"
              />
              {shown === 'swap' &&
                (venue.off || !coin ? (
                  <OffNote lines={venue.off ?? ['Nothing to swap here', 'Pick another app']} />
                ) : (
                  <SwapForm
                    venue={venue}
                    coin={coin}
                    onCoin={onCoin}
                    direction={direction}
                    onDirection={onDirection}
                    amount={amount}
                    onAmount={onAmount}
                    price={price}
                    priceFailed={priceFailed}
                    onMoveToSpot={(a) => {
                      onMove({ to: 'spot', amount: a })
                      onTab('move')
                    }}
                    onReview={review('swap')}
                  />
                ))}
              {shown === 'move' && (
                <MoveForm venue={venue} draft={move} onDraft={onMove} onReview={review('move')} />
              )}
              {shown === 'deposit' && <DepositPanel conn={conn} />}
              {shown === 'send' && (
                <SendForm venue={venue} draft={send} onDraft={setSend} onReview={review('send')} />
              )}
              {shown === 'receive' && <ReceivePanel venue={venue} />}
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  )
}
