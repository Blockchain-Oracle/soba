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
import { VenueLogo } from '@/components/kit/asset-icon'
import { FixLink } from '@/components/kit/fix-link'
import { ReceiptLine, TicketCard } from '@/components/kit/ticket-card'
import { buttonClasses } from '@/components/ui/button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tip } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api'
import { marketPrice, money } from '@/lib/format'
import { usePrepareTrade } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

/**
 * The trade ticket (Shakuro's terminal and Zentra's rail ticket, in ssych
 * ui's Swap Ticket parts: amount cards, % chips, one coloured action). It
 * asks the server to check and word the order; the read-back and Confirm
 * are the same TicketCard every Sōba trade uses, so nothing is sent until
 * Confirm.
 */

/** Hyperliquid's base fees (fees docs): taking liquidity, and resting on the book. */
const FEE = { taker: 0.00045, maker: 0.00015 }
const PERCENTS = [25, 50, 75, 100] as const
const LEVERAGE_CHIPS = [1, 2, 3, 5, 10, 20, 25, 40, 50]
const TYPE_LABEL: Record<OrderType, string> = { market: 'Market', limit: 'Limit', stop: 'Stop', twap: 'TWAP' }

const decimal = (v: string) => /^\d*\.?\d*$/.test(v)
const num = (v: string) => {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : null
}

/** One amount box (Swap Ticket's AmountCard): a label row, a big number, a unit or action at its end. */
export function AmountField({
  label,
  hint,
  value,
  onChange,
  unit,
  action,
  sub,
  id,
}: {
  label: string
  hint?: React.ReactNode
  value: string
  onChange: (v: string) => void
  unit?: string
  action?: React.ReactNode
  sub?: React.ReactNode
  id: string
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-hairline ring-inset focus-within:ring-2 focus-within:ring-accent">
      <div className="flex items-center justify-between text-xs text-muted-ink">
        <label htmlFor={id}>{label}</label>
        {hint}
      </div>
      <div className="flex items-center gap-2">
        <input
          id={id}
          value={value}
          onChange={(e) => decimal(e.target.value) && onChange(e.target.value)}
          inputMode="decimal"
          placeholder="0"
          autoComplete="off"
          className="num w-full min-w-0 bg-transparent text-2xl font-medium text-ink outline-none! placeholder:text-faint"
        />
        {action}
        {unit && <span className="shrink-0 text-sm font-medium text-muted-ink">{unit}</span>}
      </div>
      {sub && <div className="num text-xs text-muted-ink">{sub}</div>}
    </div>
  )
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
  const [receipt, setReceipt] = useState<TradeReceipt | null>(null)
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
    setReceipt(null)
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
        <Link href={ROUTES.apps} className={buttonClasses('primary', 'sm')}>
          Connect in Apps
        </Link>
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
  const margin = size / Math.max(1, leverage)
  const fee = size * (orderType === 'limit' ? FEE.maker : FEE.taker)
  const qty = entry ? size / entry : null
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
    setReceipt(null)
    prepare.mutate(req, {
      onSuccess: (r) => ('ticket' in r ? setTicket(r.ticket) : setReceipt(r.receipt)),
      onError: (err) =>
        setReceipt({
          ok: false,
          title: '',
          headline: err instanceof ApiError ? err.message : 'Couldn’t check that',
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
                ? `${VENUES[selected.venue].name} sets margin for the whole account: Sōba opens in cross`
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

      <AmountField
        id="ticket-size"
        label="Size"
        hint={
          <span className="num">{known ? `Available ${money(available)}` : 'Reading your balance…'}</span>
        }
        value={sizeText}
        onChange={setSizeText}
        unit="USD"
        sub={
          qty
            ? `≈ ${qty.toLocaleString('en-US', { maximumFractionDigits: qty >= 1 ? 3 : 6 })} ${symbol}`
            : `${symbol} perpetual`
        }
      />
      <div className="grid grid-cols-4 gap-1.5">
        {PERCENTS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={!available}
            onClick={() => setSizeText(String(Math.floor(((available * p) / 100) * 100) / 100))}
            className="h-8 rounded-sm bg-control text-xs font-medium text-body hover:bg-control-hover disabled:opacity-50"
          >
            {p}%
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2.5 py-0.5">
        <div className="flex items-center justify-between text-sm text-body">
          <span>Reduce only</span>
          <Switch checked={reduceOnly} onChange={setReduceOnly} label="Reduce only" />
        </div>
        {protectLater && (
          <p className="text-xs text-muted-ink">
            {VENUES[selected.venue].name} adds a take-profit and stop once it fills: set them on the position.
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
                  onChange={(e) => decimal(e.target.value) && set(e.target.value)}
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

      {ticket ? (
        <TicketCard
          ticket={ticket}
          onCancel={() => setTicket(null)}
          onDone={(r) => {
            setTicket(null)
            setReceipt(r)
            if (r.ok) setSizeText('')
          }}
        />
      ) : (
        <motion.button
          type="button"
          disabled={Boolean(blocked || missing) || prepare.isPending}
          onClick={submit}
          whileTap={reduced ? undefined : { scale: 0.97 }}
          className={cn(
            'flex h-12 items-center justify-center gap-2 rounded-md text-base font-semibold transition-[filter,background-color] duration-150 disabled:cursor-not-allowed',
            missing
              ? 'bg-control text-muted-ink'
              : isBuy
                ? 'bg-up text-on-down hover:brightness-110'
                : 'bg-down text-on-down hover:brightness-110',
          )}
        >
          {prepare.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {blocked?.copy ?? missing ?? verb}
        </motion.button>
      )}
      {blocked ? (
        <p className="text-sm text-muted-ink">
          {blocked.copy}
          {' · '}
          <FixLink condition={blocked} className="font-medium text-accent-ink hover:underline" />
        </p>
      ) : null}
      {receipt && <ReceiptLine receipt={receipt} />}
      <VenuePicker connections={connections} selected={selected} onPick={onPickConnection} />
    </div>
  )
}
