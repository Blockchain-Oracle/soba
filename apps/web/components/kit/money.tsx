'use client'

import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { compactMoney, money, signedCompactMoney, signedMoney, signedPercent } from '@/lib/format'
import { cn } from '@/lib/utils'
import { usePrivacy } from './privacy'

/** Shown in place of an amount while balances are hidden. */
const MASK = '••••'

/**
 * An amount of money, formatted one way everywhere: $12,345 · $12.34 · $1.2M.
 * `signed` adds + / − (PnL). Hidden while "hide balances" is on, unless it is a
 * price (`always`). Null shows a dash, never a fake zero.
 */
export function Money({
  value,
  signed,
  compact,
  always,
  tone,
  checking,
  className,
}: {
  value: number | null | undefined
  signed?: boolean
  compact?: boolean
  /** A price, not someone's money: shown even with balances hidden. */
  always?: boolean
  /** Colour by sign (PnL). */
  tone?: boolean
  /** Still on its first read: says "Checking…" instead of a dash while there's no value. */
  checking?: boolean
  className?: string
}) {
  const { hidden } = usePrivacy()
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return checking ? (
      <span className={cn('checking-text', className)}>Checking…</span>
    ) : (
      <span className={cn('num text-faint', className)}>—</span>
    )
  }
  const format = signed ? (compact ? signedCompactMoney : signedMoney) : compact ? compactMoney : money
  const text = hidden && !always ? MASK : format(value)
  return (
    <span className={cn('num', tone && (value >= 0 ? 'text-up' : 'text-down'), className)}>
      {hidden && !always && <span className="sr-only">Hidden amount</span>}
      <span aria-hidden={hidden && !always ? true : undefined}>{text}</span>
    </span>
  )
}

/**
 * A change as a small tinted pill: ↗ +2.31% · ↘ −0.84% (Zentra's pills). Colour
 * says the direction, the arrow and sign say it too.
 */
export function ChangePill({
  value,
  kind = 'pct',
  size = 'sm',
  className,
}: {
  /** A fraction for 'pct' (0.0231), dollars for 'usd'. */
  value: number | null | undefined
  kind?: 'pct' | 'usd'
  size?: 'xs' | 'sm'
  className?: string
}) {
  const { hidden } = usePrivacy()
  if (value === null || value === undefined || !Number.isFinite(value)) return null
  const up = value >= 0
  const Arrow = up ? ArrowUpRight : ArrowDownRight
  const text = kind === 'pct' ? signedPercent(value) : hidden ? MASK : signedMoney(value)
  return (
    <span
      className={cn(
        'num inline-flex shrink-0 items-center gap-0.5 rounded-xs font-medium',
        size === 'xs' ? 'h-5 px-1 text-2xs' : 'h-6 px-1.5 text-xs',
        up ? 'bg-up-soft text-up' : 'bg-down-soft text-down',
        className,
      )}
    >
      <Arrow className={size === 'xs' ? 'size-3' : 'size-3.5'} aria-hidden />
      {text}
    </span>
  )
}

/** A change as plain coloured text with its sign: +2.31% / −$12.30. */
export function Change({
  value,
  kind = 'pct',
  compact,
  className,
}: {
  value: number | null | undefined
  kind?: 'pct' | 'usd'
  compact?: boolean
  className?: string
}) {
  const { hidden } = usePrivacy()
  if (value === null || value === undefined || !Number.isFinite(value))
    return <span className={cn('num text-faint', className)}>—</span>
  const usd = compact ? signedCompactMoney : signedMoney
  const text = kind === 'pct' ? signedPercent(value) : hidden ? MASK : usd(value)
  return (
    <span className={cn('num font-medium', value >= 0 ? 'text-up' : 'text-down', className)}>{text}</span>
  )
}
