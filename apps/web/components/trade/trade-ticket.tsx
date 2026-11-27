'use client'

import {
  entryRules,
  OPEN,
  type OrderType,
  type PortfolioConnection,
  type Position,
  type TicketView,
  type TradeReceipt,
  type TradeRequest,
  VENUES,
} from '@soba/core'
import { ChevronDown, Loader2 } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import Link from 'next/link'
import { Popover, Slider } from 'radix-ui'
import { useEffect, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AmountField, AmountInput, amountProblem, isDecimal } from '@/components/kit/amount-input'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { FixLink } from '@/components/kit/fix-link'
import { MoneyResult, RetryButton, TicketCard, type TicketFact } from '@/components/kit/money-flow'
import { buttonClasses } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tip } from '@/components/ui/tooltip'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { useAddMoney } from '@/features/money/add-money'
import { ApiError } from '@/lib/api'
import { marketPrice, money } from '@/lib/format'
import { useAlertPrefs, usePrepareTrade } from '@/lib/queries'
import { appRoute, ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

/**
 * The trade ticket: side, type, margin and leverage, the size (`AmountInput`,
 * limits checked as you type), then the money flow (`41-money-flow.md`): the
 * server checks and words the order, the review card reads it back, Confirm
 * sends it, and the result lands in its own state with the next step.
 */

/** Hyperliquid's base fees (fees docs): taking liquidity, and resting on the book. */
const FEE = { taker: 0.00045, maker: 0.00015 }
const LEVERAGE_CHIPS = [1, 2, 3, 5, 10, 20, 25, 40, 50]
const TYPE_LABEL: Record<OrderType, string> = { market: 'Market', limit: 'Limit', stop: 'Stop', twap: 'TWAP' }

const num = (v: string) => {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : null
}

/** Leverage: a slider and quick picks, up to the coin's cap. */
function LeveragePicker({
  value,
  max,
  onChange,
  locked,
}: {
  value: number
  max: number
  onChange: (v: number) => void
  locked: string | null
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <Popover.Root onOpenChange={(open) => !open && onChange(draft)}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="flex h-8 items-center justify-between rounded-sm bg-control px-2.5 text-sm text-muted-ink hover:bg-control-hover"
          aria-label={`Leverage ${value}x, change it`}
        >
          Leverage
          <span className="flex items-center gap-1 font-semibold text-ink">
            {value}x <ChevronDown className="size-3.5 text-muted-ink" aria-hidden />
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-72 rounded-lg bg-surface p-4 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold text-ink">Leverage</p>
            <p className="num text-2xl font-semibold text-ink">{draft}x</p>
          </div>
          <Slider.Root
            min={1}
            max={max}
            step={1}
            value={[draft]}
            onValueChange={([v]) => setDraft(v ?? 1)}
            className="relative mt-4 flex h-5 w-full touch-none items-center select-none"
            aria-label="Leverage"
          >
            <Slider.Track className="relative h-1.5 grow rounded-full bg-control">
              <Slider.Range className="absolute h-full rounded-full accent-fill" />
            </Slider.Track>
            <Slider.Thumb className="block size-5 rounded-full bg-surface shadow-md ring-2 ring-accent focus-visible:outline-2 focus-visible:outline-accent" />
          </Slider.Root>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {LEVERAGE_CHIPS.filter((c) => c <= max).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setDraft(c)}
                className={cn(
                  'h-7 rounded-xs px-2 text-xs font-medium',
                  draft === c ? 'accent-fill' : 'bg-control text-body hover:bg-control-hover',
                )}
              >
                {c}x
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-ink">
            {locked ?? `Up to ${max}x on this coin. Higher leverage puts the liquidation price closer.`}
          </p>
          <Popover.Close
            className={buttonClasses('primary', 'sm', 'mt-3 w-full')}
            onClick={() => onChange(draft)}
          >
            Use {draft}x
          </Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Which of your logins the order goes to (only those that can open trades). */
function VenuePicker({
  connections,
  selected,
  onPick,
}: {
  connections: PortfolioConnection[]
  selected: PortfolioConnection
  onPick: (id: string) => void
}) {
  const label = `${VENUES[selected.venue].name} · ${MODE_NAME[selected.mode]}`
  if (connections.length < 2) {
    return (
      <p className="flex items-center gap-2 text-xs text-muted-ink">
        <VenueLogo venue={selected.venue} size="xs" /> {label}
      </p>
    )
  }
  return (
    <label className="flex items-center gap-2 text-xs text-muted-ink">
      <VenueLogo venue={selected.venue} size="xs" />
      <span className="sr-only">Trade on</span>
      <select
        value={selected.connectionId}
        onChange={(e) => onPick(e.target.value)}
        className="rounded-xs bg-transparent font-medium text-body outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {connections.map((c) => (
          <option key={c.connectionId} value={c.connectionId}>
            {VENUES[c.venue].name} · {MODE_NAME[c.mode]}
          </option>
        ))}
      </select>
    </label>
  )
}

export interface TicketProps {
  symbol: string
  /** Logins that can open trades now (in the mode being viewed). */
  connections: PortfolioConnection[]
  selected: PortfolioConnection | null
  onPickConnection: (id: string) => void
  /** The price now on the order's network. */
  mark: number | null
  maxLeverage: number
  onlyIsolated: boolean
  /** A price picked on the order book: fills the limit or stop price. */
  pickedPrice?: { price: number; at: number } | null
  /** Fewer parts for the rail: no TWAP, no summary rows. */
  compact?: boolean
  /** Why no login here can trade, when one is connected but can't (watch-only, paused). */
  blocked?: import('@soba/core').Condition | null
  /** Open on this side (the phone's Long and Short buttons). */
  initialSide?: 'long' | 'short'
  /** Your logins are still being read. */
  loading?: boolean
  className?: string
}

export function TradeTicket({
  symbol,
  connections,
  selected,
  onPickConnection,
  mark,
  maxLeverage,
  onlyIsolated,
  pickedPrice,
  compact = false,
  blocked = null,
  initialSide = 'long',
  loading = false,
  className,
}: TicketProps) {
  const reduced = useReducedMotion()
  const prepare = usePrepareTrade()
  const limit = useAlertPrefs().data?.settings.trading.maxOrderUsd
  const openConnect = useConnectDialog()
  const addMoney = useAddMoney()
  const position: Position | undefined = selected?.positions.find((p) => p.symbol === symbol)
  const [side, setSide] = useState<'long' | 'short'>(initialSide)
  const [orderType, setOrderType] = useState<OrderType>('market')
  const [sizeText, setSizeText] = useState('')
  const [priceText, setPriceText] = useState('')
  const [minutes, setMinutes] = useState(30)
  const [leverage, setLeverage] = useState(5)
  const [marginMode, setMarginMode] = useState<'cross' | 'isolated'>('cross')
  const [reduceOnly, setReduceOnly] = useState(false)
  const [protect, setProtect] = useState(false)
  const [tpText, setTpText] = useState('')
  const [slText, setSlText] = useState('')
  const [ticket, setTicket] = useState<TicketView | null>(null)
  // Cancelling the order a send left resting: its own review, then the same result.
  const [cancelling, setCancelling] = useState<TicketView | null>(null)
  // The last answer, and whether it came after a send (a failed send can be tried again).
  const [result, setResult] = useState<{ receipt: TradeReceipt; sent: boolean } | null>(null)
  // What the picked login's venue can take (core ENTRY_RULES): the API refuses the rest.
  const rules = entryRules(selected?.venue ?? 'hyperliquid')
  const crossOnly = !rules.isolated && !onlyIsolated

  // Hyperliquid keeps one leverage and margin mode per coin: start from the position's.
  useEffect(() => {
    if (position) {
      setLeverage(Math.round(position.leverage))
      setMarginMode(position.marginMode)
    } else setLeverage((l) => Math.min(l, maxLeverage))
  }, [position?.leverage, position?.marginMode, maxLeverage, position])
  useEffect(() => {
    if (onlyIsolated) setMarginMode('isolated')
  }, [onlyIsolated])
  // Another login may take fewer order types, or cross only.
  useEffect(() => {
    if (!rules.types.includes(orderType)) setOrderType('market')
    if (crossOnly) setMarginMode('cross')
  }, [rules, orderType, crossOnly])
  useEffect(() => {
    if (!pickedPrice) return
    if (orderType === 'market' || orderType === 'twap') setOrderType('limit')
    setPriceText(String(pickedPrice.price))
  }, [pickedPrice, orderType])
  // A new coin starts a fresh ticket.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the coin changes
  useEffect(() => {
    setSizeText('')
    setPriceText('')
    setTpText('')
    setSlText('')
    setTicket(null)
    setResult(null)
  }, [symbol])

  if (!selected && loading) {
    return (
      <Loading label="Loading your apps" className={cn('flex flex-col gap-3', className)}>
        <Skeleton className="h-9" />
        <Skeleton className="h-8" />
        <Skeleton className="h-24" />
        <Skeleton className="h-12" />
      </Loading>
    )
  }
  if (!selected) {
    return (
      <div className={cn('flex flex-col items-start gap-3 rounded-lg bg-raised p-4', className)}>
        <p className="text-md font-semibold text-ink">Trade {symbol} from Sōba</p>
        <p className="text-sm text-muted-ink">
          Connect an app to trade. Review each order before sending it.
        </p>
        <button type="button" onClick={() => openConnect()} className={buttonClasses('primary', 'sm')}>
          Connect an app
        </button>
      </div>
    )
  }

  // Null until the account's first read lands: never shown as $0.
  const known = selected.freeUsd !== null && selected.freeUsd !== undefined
  const free = selected.freeUsd ?? 0
  const size = num(sizeText) ?? 0
  const price = num(priceText)
  const entry = orderType === 'limit' || orderType === 'stop' ? (price ?? mark) : mark
  const available = Math.max(0, free * leverage)
  const app = VENUES[selected.venue].name
  // Closing never counts against the limit; opening can't pass it, so Max stops there too.
  const orderLimit = reduceOnly ? undefined : limit
  const sizeMax = known
    ? orderLimit === undefined
      ? available
      : Math.min(available, orderLimit * leverage)
    : null
  const problem = amountProblem(size, {
    min: OPEN.minOrderUsd,
    limit: orderLimit,
    max: sizeMax,
    app,
    leverage,
  })
  const margin = size / Math.max(1, leverage)
  const fee = size * (orderType === 'limit' ? FEE.maker : FEE.taker)
  const isBuy = side === 'long'
  const tp = num(tpText)
  const sl = num(slText)
  const pctOf = (p: number | null) =>
    p && entry
      ? `${p >= entry ? '+' : '−'}${Math.abs(((p - entry) / entry) * 100 * leverage).toFixed(1)}% on margin`
      : null
  const lockedMode = position
    ? `Your ${symbol} position is ${position.marginMode}: leverage changes apply to it too.`
    : null
  const canProtect = !reduceOnly && rules.protects.includes(orderType)
  // The venue adds a take-profit and stop only after a fill (Binance's resting orders).
  const protectLater = !reduceOnly && orderType !== 'twap' && !canProtect

  const request = (): TradeRequest | null => {
    if (!size || blocked) return null
    return {
      kind: 'open',
      connectionId: selected.connectionId,
      symbol,
      side,
      orderType,
      sizeUsd: size,
      leverage,
      marginMode,
      price: orderType === 'limit' || orderType === 'stop' ? (price ?? undefined) : undefined,
      twapMinutes: orderType === 'twap' ? minutes : undefined,
      reduceOnly,
      takeProfit: canProtect && protect ? tp : null,
      stopLoss: canProtect && protect ? sl : null,
    }
  }
  const submit = () => {
    const req = request()
    if (!req) return
    setResult(null)
    prepare.mutate(req, {
      onSuccess: (r) =>
        'ticket' in r ? setTicket(r.ticket) : setResult({ receipt: r.receipt, sent: false }),
      onError: (err) =>
        setResult({
          receipt: {
            ok: false,
            title: '',
            headline: err instanceof ApiError ? err.message : 'Couldn’t check that',
          },
          sent: false,
        }),
    })
  }
  const verb = reduceOnly
    ? isBuy
      ? `Buy back ${symbol}`
      : `Sell ${symbol}`
    : orderType === 'market'
      ? `${isBuy ? 'Long' : 'Short'} ${symbol}`
      : orderType === 'twap'
        ? `Start TWAP ${isBuy ? 'buy' : 'sell'}`
        : `Place ${orderType} ${isBuy ? 'buy' : 'sell'}`
  const missing = !size
    ? 'Enter a size'
    : (orderType === 'limit' || orderType === 'stop') && !price
      ? `Enter a ${orderType} price`
      : null

  // The side in words and colour: "Long BTC", "Limit buy BTC", "Sell BTC".
  const action = reduceOnly
    ? isBuy
      ? 'Buy back'
      : 'Sell'
    : orderType === 'market'
      ? isBuy
        ? 'Long'
        : 'Short'
      : `${TYPE_LABEL[orderType]} ${isBuy ? 'buy' : 'sell'}`
  const tone = isBuy ? 'up' : 'down'

  if (ticket) {
    const coins = entry ? size / entry : null
    const facts: TicketFact[] = [
      { label: 'Amount', value: money(size) },
      {
        label: symbol,
        value: coins ? coins.toLocaleString('en-US', { maximumFractionDigits: coins >= 1 ? 4 : 6 }) : '—',
      },
      {
        label: orderType === 'market' ? 'Price now' : `${TYPE_LABEL[orderType]} price`,
        value: entry ? marketPrice(entry) : '—',
      },
      { label: 'Leverage', value: `${leverage}x · ${marginMode === 'cross' ? 'Cross' : 'Isolated'}` },
      { label: 'Margin', value: money(margin) },
      ...(orderType === 'twap'
        ? [{ label: 'Spread over', value: minutes >= 60 ? `${minutes / 60}h` : `${minutes}m` }]
        : []),
      ...(canProtect && protect && (tp || sl)
        ? [
            {
              label: 'Take profit · Stop',
              value: `${tp ? marketPrice(tp) : '—'} · ${sl ? marketPrice(sl) : '—'}`,
            },
          ]
        : []),
      { label: 'Fee', value: `≈ ${money(fee)}` },
    ]
    // What it does to what you already hold (bug 2: never a silent add).
    const note = position
      ? position.side === side
        ? `Adds to your ${symbol} ${position.side}`
        : `Reduces your ${symbol} ${position.side}`
      : null
    return (
      <div className={cn('flex flex-col', className)}>
        <TicketCard
          bare
          ticket={ticket}
          tone={tone}
          confirmLabel={`Confirm ${action.toLowerCase()}`}
          head={
            <div className="flex items-center gap-3">
              <span className="relative shrink-0">
                <AssetIcon symbol={symbol} size="xl" />
                <VenueLogo
                  venue={selected.venue}
                  size="xs"
                  className="absolute -right-1 -bottom-1 rounded-full ring-2 ring-surface"
                />
              </span>
              <div className="min-w-0">
                <p className="text-lg font-semibold text-ink">
                  <span className={isBuy ? 'text-up' : 'text-down'}>{action}</span> {symbol}
                </p>
                <p className="text-sm text-muted-ink">
                  {app} ·{' '}
                  <span className={selected.mode === 'test' ? 'text-practice' : undefined}>
                    {MODE_NAME[selected.mode]}
                  </span>
                </p>
              </div>
            </div>
          }
          facts={facts}
          note={note}
          onCancel={() => setTicket(null)}
          onRecheck={() => {
            setTicket(null)
            submit()
          }}
          onDone={(r) => {
            setTicket(null)
            setResult({ receipt: r, sent: true })
            if (r.ok) setSizeText('')
          }}
        />
      </div>
    )
  }

  if (cancelling)
    return (
      <div className={cn('flex flex-col', className)}>
        <TicketCard
          bare
          ticket={cancelling}
          tone="down"
          confirmLabel="Cancel order"
          onCancel={() => setCancelling(null)}
          onDone={(r) => {
            setCancelling(null)
            setResult({ receipt: r, sent: true })
          }}
        />
      </div>
    )

  if (result?.sent) {
    const back = (label: string) => (
      <button
        type="button"
        onClick={() => setResult(null)}
        className={buttonClasses('ghost', 'md', 'w-full')}
      >
        {label}
      </button>
    )
    return (
      <div className={cn('flex flex-col', className)}>
        <MoneyResult
          hero
          receipt={result.receipt}
          actions={(state, receipt) => {
            const orderId = receipt.about?.orderId
            if (state === 'resting')
              return (
                <>
                  <Link
                    href={`${appRoute(selected.venue)}?tab=orders`}
                    className={buttonClasses('primary', 'md', 'w-full')}
                  >
                    View order
                  </Link>
                  {orderId && receipt.about ? (
                    <button
                      type="button"
                      disabled={prepare.isPending}
                      onClick={() =>
                        prepare.mutate(
                          { kind: 'cancel', connectionId: receipt.about!.connectionId, orderId },
                          {
                            onSuccess: (r) =>
                              'ticket' in r
                                ? setCancelling(r.ticket)
                                : setResult({ receipt: r.receipt, sent: true }),
                          },
                        )
                      }
                      className={buttonClasses('ghost-danger', 'md', 'w-full')}
                    >
                      {prepare.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                      Cancel order
                    </button>
                  ) : null}
                  {back('New trade')}
                </>
              )
            if (state === 'done' || state === 'partial' || state === 'approved')
              return (
                <>
                  <Link
                    href={`${appRoute(selected.venue)}?tab=positions`}
                    className={buttonClasses('primary', 'md', 'w-full')}
                  >
                    View position
                  </Link>
                  {back('New trade')}
                </>
              )
            if (state === 'unknown' || state === 'cancelled')
              return (
                <>
                  <Link href={ROUTES.activity} className={buttonClasses('primary', 'md', 'w-full')}>
                    Open Activity
                  </Link>
                  {back('New trade')}
                </>
              )
            return (
              <>
                {/* The graph knows the fix now (an approval gone, trading off): that, not a retry. */}
                {blocked ? (
                  <FixLink condition={blocked} className={buttonClasses('primary', 'md', 'w-full')} />
                ) : (
                  <RetryButton onClick={submit} className="h-10 w-full" />
                )}
                {back('Change it')}
              </>
            )
          }}
        />
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <SegmentedControl
        equalWidth
        label="Long or short"
        value={side}
        onChange={(v) => setSide(v as 'long' | 'short')}
        options={[
          { value: 'long', label: reduceOnly ? 'Buy' : 'Long' },
          { value: 'short', label: reduceOnly ? 'Sell' : 'Short' },
        ]}
        className="w-full"
      />
      <SegmentedControl
        size="sm"
        equalWidth
        label="Order type"
        value={orderType}
        onChange={(v) => setOrderType(v as OrderType)}
        options={rules.types
          .filter((t) => !compact || t === 'market' || t === 'limit')
          .map((t) => ({
            value: t,
            label: TYPE_LABEL[t],
          }))}
        className="w-full"
      />
      <div className="grid grid-cols-2 gap-2">
        <Tip
          label={
            onlyIsolated
              ? `${symbol} trades isolated only`
              : crossOnly
                ? `${app} sets margin for the whole account: Sōba opens in cross`
                : (lockedMode ?? 'Cross shares margin across positions; isolated keeps it to this one')
          }
        >
          <button
            type="button"
            disabled={onlyIsolated || crossOnly || Boolean(position)}
            onClick={() => setMarginMode((m) => (m === 'cross' ? 'isolated' : 'cross'))}
            className="flex h-8 items-center justify-between rounded-sm bg-control px-2.5 text-sm text-muted-ink hover:bg-control-hover disabled:cursor-not-allowed"
          >
            Margin <span className="font-semibold text-ink capitalize">{marginMode}</span>
          </button>
        </Tip>
        <LeveragePicker value={leverage} max={maxLeverage} onChange={setLeverage} locked={lockedMode} />
      </div>

      {(orderType === 'limit' || orderType === 'stop') && (
        <AmountField
          id="ticket-price"
          label={orderType === 'limit' ? 'Limit price' : 'Stop price (sets it off)'}
          value={priceText}
          onChange={setPriceText}
          unit="USD"
          action={
            mark ? (
              <button
                type="button"
                onClick={() => setPriceText(String(mark))}
                className="shrink-0 rounded-xs px-1.5 py-0.5 text-xs font-semibold text-accent-ink hover:bg-accent-soft"
              >
                Mid
              </button>
            ) : null
          }
          sub={mark ? `Now ${marketPrice(mark)}` : undefined}
        />
      )}

      {orderType === 'twap' && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-ink">Spread over</p>
          <SegmentedControl
            size="sm"
            label="How long the TWAP runs"
            value={String(minutes)}
            onChange={(v) => setMinutes(Number(v))}
            options={OPEN.twapChoices.map((m) => ({
              value: String(m),
              label: m >= 60 ? `${m / 60}h` : `${m}m`,
            }))}
          />
        </div>
      )}

      <AmountInput
        usd={sizeText}
        onUsd={setSizeText}
        price={entry}
        symbol={symbol}
        max={sizeMax}
        maxNote={`at ${leverage}x`}
        free={known && !reduceOnly ? free : null}
        onAddMoney={addMoney ? () => addMoney(selected.connectionId) : undefined}
        min={OPEN.minOrderUsd}
        limit={orderLimit}
        leverage={leverage}
        app={app}
      />

      <div className="flex flex-col gap-2.5 py-0.5">
        <div className="flex items-center justify-between text-sm text-body">
          <span>Reduce only</span>
          <Switch checked={reduceOnly} onChange={setReduceOnly} label="Reduce only" />
        </div>
        {protectLater && (
          <p className="text-xs text-muted-ink">
            {app} adds a take-profit and stop once it fills: set them on the position.
          </p>
        )}
        {canProtect && (
          <div className="flex items-center justify-between text-sm text-body">
            <span>Take profit and stop</span>
            <Switch checked={protect} onChange={setProtect} label="Take profit and stop" />
          </div>
        )}
        {canProtect && protect && (
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['tp', 'Take profit', tpText, setTpText, tp],
                ['sl', 'Stop', slText, setSlText, sl],
              ] as const
            ).map(([key, label, text, set, value]) => (
              <label
                key={key}
                className="flex flex-col gap-1 rounded-md bg-raised px-3 py-2 ring-1 ring-hairline ring-inset focus-within:ring-2 focus-within:ring-accent"
              >
                <span className="text-xs text-muted-ink">{label}</span>
                <input
                  value={text}
                  onChange={(e) => isDecimal(e.target.value) && set(e.target.value)}
                  inputMode="decimal"
                  placeholder={
                    entry
                      ? String(Math.round(entry * ((key === 'tp') === isBuy ? 1.04 : 0.98) * 100) / 100)
                      : 'Price'
                  }
                  className="num w-full bg-transparent text-md font-medium text-ink outline-none! placeholder:text-faint"
                />
                <span className={cn('num text-2xs', key === 'tp' ? 'text-up' : 'text-down')}>
                  {pctOf(value) ?? ' '}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {!compact && (
        <dl className="flex flex-col gap-1.5 border-t border-hairline pt-3 text-sm">
          {[
            ['Margin', size ? money(margin) : '—'],
            ['Position value', size ? money(size) : '—'],
            [`Fee (${orderType === 'limit' ? 'maker' : 'taker'})`, size ? `≈ ${money(fee)}` : '—'],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between">
              <dt className="text-muted-ink">{k}</dt>
              <dd className="num font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {blocked ? (
        // Refused (`41-money-flow.md`): why, in one line, and the one fix, in place of the action.
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-md bg-raised px-3.5 py-2.5">
          <span className="text-sm text-body">{blocked.copy}</span>
          <FixLink condition={blocked} className={buttonClasses('secondary', 'sm')} />
        </div>
      ) : (
        <motion.button
          type="button"
          disabled={Boolean(missing || problem) || prepare.isPending}
          onClick={submit}
          whileTap={reduced ? undefined : { scale: 0.97 }}
          className={cn(
            'flex h-12 items-center justify-center gap-2 rounded-md text-base font-semibold transition-[filter,background-color] duration-150 disabled:cursor-not-allowed',
            missing || problem
              ? 'bg-control text-muted-ink'
              : isBuy
                ? 'bg-up text-on-up hover:brightness-110'
                : 'bg-down text-on-down hover:brightness-110',
          )}
        >
          {prepare.isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : missing || problem ? null : (
            <AssetIcon symbol={symbol} size="sm" />
          )}
          {prepare.isPending ? 'Checking…' : (missing ?? verb)}
        </motion.button>
      )}
      {result ? <MoneyResult receipt={result.receipt} state="failed" /> : null}
      <VenuePicker connections={connections} selected={selected} onPick={onPickConnection} />
    </div>
  )
}
