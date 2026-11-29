'use client'

import type { PortfolioConnection } from '@soba/core'
import { ChartCandlestick, Plus, Send, Settings, Trophy } from 'lucide-react'
import Link from 'next/link'
import { AppMark, LoginPill, WorldPill } from '@/components/kit/app-mark'
import { LiveNumber } from '@/components/kit/live-number'
import { Button, buttonClasses } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { useAddMoney } from '@/features/money/add-money'
import { loginStatus } from '@/lib/graph'
import { appRoute, DEFAULT_TRADE_COIN, ROUTES, tradeRoute } from '@/lib/routes'
import { shortAddress, VENUE_TINT } from '@/lib/venues'

/** The one thing you'd do here first, by kind of app. */
function primaryOf(c: PortfolioConnection) {
  const app = appRoute(c.venue)
  if (c.venue === 'polymarket') return { href: ROUTES.bets, label: 'New bet', icon: <Trophy /> }
  if (c.venue === 'gram' || c.venue === 'trust' || c.venue === 'coinbase')
    return {
      href: `${app}?tab=coins`,
      label: c.venue === 'coinbase' ? 'Buy or sell' : 'Send or swap',
      icon: <Send />,
    }
  return {
    href: `${tradeRoute(DEFAULT_TRADE_COIN)}?connection=${encodeURIComponent(c.connectionId)}`,
    label: 'New trade',
    icon: <ChartCandlestick />,
  }
}

/**
 * An app's page header: whose page this is (the real logo, and a faint tint
 * of that app's brand colour behind it, nowhere else), Real or Practice, what
 * it can do now with its one fix, its value, and the first thing to do here.
 */
export function AppHeader({ connection }: { connection: PortfolioConnection }) {
  const c = connection
  const blocked = loginStatus(c)
  const primary = primaryOf(c)
  const addMoney = useAddMoney()
  return (
    <header className="relative overflow-hidden rounded-xl bg-surface p-5 shadow-sm sm:p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          background: `radial-gradient(90% 120% at 0% 0%, ${VENUE_TINT[c.venue]} 0%, transparent 55%)`,
        }}
      />
      <div className="relative flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 flex-col gap-3">
          <AppMark
            venue={c.venue}
            name={c.name}
            custody={c.custody}
            size="lg"
            sub={
              c.custody === 'server'
                ? `Sōba holds its keys and signs its sends · ${shortAddress(c.accountRef)}`
                : c.accountRef
                  ? shortAddress(c.accountRef)
                  : undefined
            }
          />
          <div className="flex flex-wrap items-center gap-2">
            <WorldPill mode={c.mode} />
            <LoginPill condition={blocked} />
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 max-sm:items-start">
          <LiveNumber
            value={c.valueUsd}
            checking={c.health === 'connecting'}
            className="text-4xl font-semibold tracking-tight text-ink max-sm:text-3xl"
          />
          <span className="flex items-center gap-1 text-sm text-muted-ink">
            {c.freeUsd !== null && c.freeUsd !== undefined ? (
              <>
                <LiveNumber value={c.freeUsd} className="text-body" /> free to trade
              </>
            ) : c.health === 'connecting' ? (
              'Reading the balance'
            ) : (
              'Value now'
            )}
          </span>
        </div>
      </div>
      {c.money && !blocked && (
        // Its main job can't be paid for now: where the money is, and the fix.
        <div className="relative mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-warn-soft px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1 text-ink">{c.money.copy}</span>
          {addMoney && c.money.fixCopy && (
            <button
              type="button"
              onClick={() => addMoney(c.connectionId)}
              className="font-medium text-accent-ink hover:underline"
            >
              {c.money.fixCopy}
            </button>
          )}
        </div>
      )}
      <div className="relative mt-5 flex items-center gap-2">
        <Link
          href={primary.href}
          aria-disabled={blocked ? true : undefined}
          className={buttonClasses('primary', 'md', blocked ? 'pointer-events-none opacity-45' : undefined)}
        >
          <span className="[&>svg]:size-4">{primary.icon}</span>
          {primary.label}
        </Link>
        {addMoney && (
          <Button variant="secondary" size="md" onClick={() => addMoney(c.connectionId)}>
            <Plus className="size-4" aria-hidden />
            Add money
          </Button>
        )}
        <Tip label="This app's settings">
          <Link
            href={`${appRoute(c.venue)}?tab=settings`}
            aria-label={`${c.venue} settings`}
            className={buttonClasses('secondary', 'md', undefined, { icon: true })}
          >
            <Settings className="size-4" aria-hidden />
          </Link>
        </Tip>
      </div>
    </header>
  )
}
