'use client'

import NumberFlow from '@number-flow/react'
import { useEffect, useRef, useState } from 'react'
import { usePrivacy } from '@/components/kit/privacy'
import { cn } from '@/lib/utils'

/**
 * A number that is alive: digits roll to the new value, and a change flashes
 * once in up or down, then settles back to ink. Text never wears the series or
 * money colour for long (dataviz rule: text wears text tokens). Hidden balances
 * show a mask, never the value.
 */
export function LiveNumber({
  value,
  format = 'usd',
  signed = false,
  compact = false,
  checking = false,
  className,
}: {
  value: number | null | undefined
  format?: 'usd' | 'percent' | 'plain'
  signed?: boolean
  compact?: boolean
  /** Still on its first read: says "Checking…" instead of a dash while there's no value. */
  checking?: boolean
  className?: string
}) {
  const { hidden } = usePrivacy()
  const last = useRef<number | null>(null)
  const [flash, setFlash] = useState<'up' | 'down' | null>(null)

  useEffect(() => {
    if (value === null || value === undefined) return
    if (last.current !== null && value !== last.current) {
      setFlash(value > last.current ? 'up' : 'down')
      const t = setTimeout(() => setFlash(null), 700)
      last.current = value
      return () => clearTimeout(t)
    }
    last.current = value
  }, [value])

  if (value === null || value === undefined)
    return checking ? (
      <span className={cn('checking-text', className)}>Checking…</span>
    ) : (
      <span className={cn('num text-faint', className)}>—</span>
    )
  if (hidden && format !== 'percent') return <span className={cn('num', className)}>••••</span>

  return (
    <NumberFlow
      locales="en-US"
      value={format === 'percent' ? value / 100 : value}
      format={{
        style: format === 'usd' ? 'currency' : format === 'percent' ? 'percent' : 'decimal',
        currency: 'USD',
        notation: compact ? 'compact' : 'standard',
        maximumFractionDigits: compact
          ? 2
          : format === 'percent'
            ? 2
            : value !== 0 && Math.abs(value) < 1
              ? 4
              : 2,
        signDisplay: signed ? 'exceptZero' : 'auto',
      }}
      className={cn(
        'num transition-colors duration-700',
        flash === 'up' && 'text-up',
        flash === 'down' && 'text-down',
        className,
      )}
    />
  )
}
