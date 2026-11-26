'use client'

import { type PortfolioConnection, protectedBeforeLiquidation, VENUES } from '@soba/core'
import { CircleAlert, Trophy } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { VenueLogo } from '@/components/kit/asset-icon'
import { FixLink } from '@/components/kit/fix-link'
import { loginStatus } from '@/lib/graph'
import { appRoute } from '@/lib/routes'

/** Within this move of liquidation, with no stop in front of it, a position needs you. */
const NEAR_LIQUIDATION_PCT = 10

interface Need {
  key: string
  venue: PortfolioConnection['venue']
  icon: ReactNode
  text: string
  action: ReactNode
}

/** What needs you now, across every app, most urgent first. Empty: nothing shows at all. */
function needsOf(connections: PortfolioConnection[]): Need[] {
  const out: Need[] = []
  for (const c of connections) {
    const app = VENUES[c.venue].name
    for (const p of c.positions) {
      const d = p.liquidationDistancePct
      if (d === null || d >= NEAR_LIQUIDATION_PCT || protectedBeforeLiquidation(p)) continue
      out.push({
        key: `liq:${c.connectionId}:${p.instrument}:${p.side}`,
        venue: c.venue,
        icon: <CircleAlert className="size-4 text-down" aria-hidden />,
        text: `${p.symbol} ${p.side} is ${d.toFixed(1)}% from liquidation · ${app}`,
        action: (
          <Link
            className="font-medium text-ink underline underline-offset-4"
            href={`${appRoute(c.venue)}?tab=positions`}
          >
            Protect it
          </Link>
        ),
      })
    }
    const blocked = loginStatus(c)
    if (blocked)
      out.push({
        key: `login:${c.connectionId}`,
        venue: c.venue,
        icon: <CircleAlert className="size-4 text-warn" aria-hidden />,
        // The reason names the app already ("Trading is off on Bybit").
        text: blocked.copy.includes(app) ? blocked.copy : `${app} · ${blocked.copy}`,
        action: <FixLink condition={blocked} className="font-medium text-ink underline underline-offset-4" />,
      })
    const won = c.predictions.filter((b) => b.redeemable)
    if (won.length)
      out.push({
        key: `won:${c.connectionId}`,
        venue: c.venue,
        icon: <Trophy className="size-4 text-up" aria-hidden />,
        text: `${won.length === 1 ? 'A bet' : `${won.length} bets`} won · ${app}`,
        action: (
          <Link
            className="font-medium text-ink underline underline-offset-4"
            href={`${appRoute(c.venue)}?tab=claim`}
          >
            Claim
          </Link>
        ),
      })
    for (const warning of c.login.warnings)
      out.push({
        key: `warn:${c.connectionId}:${warning}`,
        venue: c.venue,
        icon: <CircleAlert className="size-4 text-warn" aria-hidden />,
        text: `${app} · ${warning}`,
        action: (
          <Link
            className="font-medium text-ink underline underline-offset-4"
            href={`${appRoute(c.venue)}?tab=settings`}
          >
            Open
          </Link>
        ),
      })
  }
  return out
}

export function NeedsYou({ connections }: { connections: PortfolioConnection[] }) {
  const needs = needsOf(connections)
  if (needs.length === 0) return null
  return (
    <section
      aria-labelledby="needs-you"
      className="rounded-lg bg-surface p-1.5 shadow-sm ring-1 ring-warn/20"
    >
      <h2 id="needs-you" className="px-3 pt-2.5 pb-1.5 text-sm font-semibold text-ink">
        Needs you · {needs.length}
      </h2>
      <ul className="flex flex-col">
        {needs.map((n) => (
          <li key={n.key} className="flex items-center gap-3 rounded-md px-3 py-2.5 hover:bg-raised">
            <span className="relative shrink-0">
              <VenueLogo venue={n.venue} size="sm" />
              <span className="absolute -right-1 -bottom-1 rounded-full bg-surface">{n.icon}</span>
            </span>
            <span className="min-w-0 flex-1 text-sm text-body">{n.text}</span>
            <span className="shrink-0 text-sm">{n.action}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
