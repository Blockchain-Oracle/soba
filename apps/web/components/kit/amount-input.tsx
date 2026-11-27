'use client'

import { ArrowUpDown } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useId, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { money } from '@/lib/format'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

const CHIPS = [25, 50, 75, 100] as const
export const isDecimal = (v: string) => /^\d*\.?\d*$/.test(v)
const num = (v: string) => {
  const n = Number.parseFloat(v)
  return Number.isFinite(n) ? n : null
}

/**
 * One amount box (the 21st pick "Swap Ticket", ssychui): a label row, a big
 * number, a unit or an action at its end, and a line under it. Prices,
 * stakes and bets use it as is; sizes use `AmountInput`.
 */
export function AmountField({
  label,
  hint,
  value,
  onChange,
  unit,
  action,
  sub,
  id: given,
  invalid,
  describedBy,
}: {
  label: string
  hint?: ReactNode
  value: string
  onChange: (v: string) => void
  unit?: string
  action?: ReactNode
  sub?: ReactNode
  id?: string
  invalid?: boolean
  describedBy?: string
}) {
  const own = useId()
  const id = given ?? own
  return (
    <div
      className={cn(
        'flex flex-col gap-1.5 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-inset focus-within:ring-2',
        invalid ? 'ring-down/60 focus-within:ring-down' : 'ring-hairline focus-within:ring-focus',
      )}
    >
      <div className="flex items-center justify-between gap-3 text-xs text-muted-ink">
        <label htmlFor={id}>{label}</label>
        {hint}
      </div>
      <div className="flex items-center gap-2">
        <input
          id={id}
          value={value}
          onChange={(e) => isDecimal(e.target.value) && onChange(e.target.value)}
          inputMode="decimal"
          placeholder="0"
          autoComplete="off"
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className="num w-full min-w-0 bg-transparent text-2xl font-medium text-ink outline-none! placeholder:text-faint"
        />
        {action}
        {unit ? <span className="shrink-0 text-sm font-medium text-muted-ink">{unit}</span> : null}
      </div>
      {sub ? <div className="num text-xs text-muted-ink">{sub}</div> : null}
    </div>
  )
}

/** What's wrong with an amount, in one line, or null. Checked as you type (`41-money-flow.md` §2). */
export function amountProblem(
  usd: number,
  {
    min,
    limit,
    max,
    app,
    leverage = 1,
  }: { min?: number; limit?: number; max?: number | null; app: string; leverage?: number },
): { text: string; fix?: { href: string; label: string }; over?: true } | null {
  if (!usd) return null
  if (min !== undefined && usd < min) return { text: `${app}'s minimum is ${money(min)}` }
  // The limit is on what an order puts at risk: its margin, size ÷ leverage (as the server counts it).
  const risk = usd / Math.max(1, leverage)
  if (limit !== undefined && risk > limit)
    return {
      text:
        leverage > 1
          ? `Puts ${money(risk)} at risk, over your ${money(limit)} limit`
          : `Over your ${money(limit)} limit per order`,
      fix: { href: `${ROUTES.settings}?tab=trading`, label: 'Change it' },
    }
  if (max !== null && max !== undefined && usd > max)
    return { text: `Up to ${money(max)} on ${app}`, over: true }
  return null
}

/**
 * The size you trade, engineered for Sōba: type dollars or the coin (the
 * other shows live under it), pick 25/50/75% or Max of what you can open,
 * and see any problem the moment you type it, in one line, never a toast.
 * The value is always kept in dollars.
 */
export function AmountInput({
  label = 'Size',
  usd,
  onUsd,
  price,
  symbol,
  max,
  maxNote,
  min,
  limit,
  leverage,
  app,
  free,
  onAddMoney,
  className,
}: {
  label?: string
  /** For perps: the limit counts the margin, size ÷ leverage. */
  leverage?: number
  /** The amount in dollars, as typed. */
  usd: string
  onUsd: (v: string) => void
  /** The coin's price, for the coin view. Null hides the switch. */
  price: number | null
  symbol: string
  /** The most you can open now (free × leverage), or null while it's read. */
  max: number | null
  /** Money free where this trades: the line under it says how much of it this uses. */
  free?: number | null
  /** Opens Add money on this app: the fix when it's more than is free. */
  onAddMoney?: () => void
  /** Plain words after the max, e.g. "at 5x". */
  maxNote?: string
  min?: number
  limit?: number
  /** The app's name, for the limit lines ("Bybit's minimum is $5"). */
  app: string
  className?: string
}) {
  const id = useId()
  const [inCoin, setInCoin] = useState(false)
  const usdValue = num(usd) ?? 0
  const coinValue = price ? usdValue / price : null
  const digits = (coinValue ?? 0) >= 1 ? 4 : 6
  const shown = inCoin ? (coinValue ? String(Number(coinValue.toFixed(digits))) : '') : usd
  const problem = amountProblem(usdValue, { min, limit, max, app, leverage })

  const set = (v: string) => {
    if (!inCoin || !price) return onUsd(v)
    const n = num(v)
    onUsd(n === null ? '' : String(Math.round(n * price * 100) / 100))
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <AmountField
        id={id}
        label={label}
        hint={
          <span className="num">
            {max === null ? 'Reading your balance…' : `Up to ${money(max)}${maxNote ? ` ${maxNote}` : ''}`}
          </span>
        }
        value={shown}
        onChange={set}
        invalid={Boolean(problem)}
        describedBy={problem ? `${id}-problem` : undefined}
        action={
          price ? (
            <button
              type="button"
              onClick={() => setInCoin((v) => !v)}
              aria-label={`Type the amount in ${inCoin ? 'dollars' : symbol}`}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-sm bg-control px-2.5 text-sm font-medium text-ink hover:bg-control-hover"
            >
              {inCoin ? <AssetIcon symbol={symbol} size="xs" /> : null}
              {inCoin ? symbol : 'USD'}
              <ArrowUpDown className="size-3.5 text-muted-ink" aria-hidden />
            </button>
          ) : (
            <span className="shrink-0 text-sm font-medium text-muted-ink">USD</span>
          )
        }
        sub={
          usdValue && price
            ? inCoin
              ? `≈ ${money(usdValue)}`
              : `≈ ${(coinValue ?? 0).toLocaleString('en-US', { maximumFractionDigits: digits })} ${symbol}`
            : `${symbol} at ${price ? money(price) : '—'}`
        }
      />
      <div className="grid grid-cols-4 gap-1.5">
        {CHIPS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={!max}
            onClick={() => onUsd(String(Math.floor((max ?? 0) * p) / 100))}
            className="h-8 rounded-sm bg-control text-xs font-medium text-body transition-colors hover:bg-control-hover hover:text-ink disabled:opacity-40"
          >
            {p === 100 ? 'Max' : `${p}%`}
          </button>
        ))}
      </div>
      {problem ? (
        <p id={`${id}-problem`} role="alert" className="flex flex-wrap gap-x-2 text-sm text-down">
          {problem.text}
          {problem.fix ? (
            <Link href={problem.fix.href} className="font-medium text-ink underline underline-offset-4">
              {problem.fix.label}
            </Link>
          ) : problem.over && onAddMoney ? (
            <button
              type="button"
              onClick={onAddMoney}
              className="font-medium text-ink underline underline-offset-4"
            >
              Add money
            </button>
          ) : null}
        </p>
      ) : usdValue > 0 && typeof free === 'number' ? (
        // What it uses, against what's free (`36-` §7): margin for perps, the dollars for spot.
        <p className="num text-sm text-muted-ink">
          Uses {money(usdValue / Math.max(1, leverage ?? 1))} of {money(free)} free
        </p>
      ) : null}
    </div>
  )
}
