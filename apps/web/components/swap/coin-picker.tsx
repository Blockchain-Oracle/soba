'use client'

import type { Holding } from '@soba/core'
import { Check, Search } from 'lucide-react'
import { Popover } from 'radix-ui'
import { type ReactNode, useMemo, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { Money } from '@/components/kit/money'
import { cn } from '@/lib/utils'
import { iconOf, nameOf, qty } from './coins'

/**
 * Pick the coin to swap (the market header's coin switcher, as a token list):
 * what you hold first, then the rest, filtered as you type. The trigger is
 * whatever it wraps, so the page header and the swap card share it.
 */
export function CoinPicker({
  coins,
  holdings,
  value,
  onPick,
  align = 'end',
  children,
}: {
  coins: string[]
  holdings: Holding[]
  value: string
  onPick: (coin: string) => void
  align?: 'start' | 'end'
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const held = useMemo(() => new Map(holdings.map((h) => [h.asset, h])), [holdings])
  const list = useMemo(() => {
    const q = query.trim().toUpperCase()
    return coins
      .filter((c) => !q || c.includes(q) || nameOf(c).toUpperCase().includes(q))
      .sort((a, b) => (held.get(b)?.valueUsd ?? 0) - (held.get(a)?.valueUsd ?? 0))
  }, [coins, query, held])

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align={align}
          sideOffset={8}
          collisionPadding={16}
          className="z-50 flex max-h-[min(70vh,420px)] w-72 flex-col rounded-lg bg-surface p-2 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          {coins.length > 6 && (
            <label className="relative mb-2 block">
              <span className="sr-only">Find a coin</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint"
                aria-hidden
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find a coin"
                className="h-9 w-full rounded-md bg-control pr-3 pl-9 text-md text-ink outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent"
              />
            </label>
          )}
          <ul className="no-scrollbar min-h-0 flex-1 overflow-y-auto" aria-label="Coins">
            {list.map((coin) => {
              const h = held.get(coin)
              const selected = coin === value
              return (
                <li key={coin}>
                  <button
                    type="button"
                    aria-current={selected || undefined}
                    onClick={() => {
                      onPick(coin)
                      setOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-left transition-colors hover:bg-control',
                      selected && 'bg-accent-soft hover:bg-accent-soft-hover',
                    )}
                  >
                    <AssetIcon symbol={iconOf(coin)} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-md font-semibold text-ink">{coin}</span>
                      <span className="block truncate text-xs text-muted-ink">{nameOf(coin)}</span>
                    </span>
                    {h ? (
                      <span className="num text-right">
                        <span className="block text-sm font-medium text-ink">{qty(h.amount)}</span>
                        <span className="block text-xs text-muted-ink">
                          <Money value={h.valueUsd} />
                        </span>
                      </span>
                    ) : (
                      selected && <Check className="size-4 text-accent-ink" aria-hidden />
                    )}
                  </button>
                </li>
              )
            })}
            {list.length === 0 && (
              <li className="px-2 py-6 text-center text-sm text-muted-ink">No coin by that name</li>
            )}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
