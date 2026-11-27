'use client'

import type { PortfolioConnection } from '@soba/core'
import { ClaimBanner } from '@/components/bets/claim-lazy'
import { EarnPage } from '@/components/earn/earn-page'
import { FixLink } from '@/components/kit/fix-link'
import { InlineAlert } from '@/components/ui/inline-alert'
import { canOn } from '@/lib/graph'

/**
 * An app's Earn tab: what its coins earn where they sit. When the graph says
 * this app can't earn here (Practice, or the login can't), it says why and
 * offers the fix, as every refusal does (rule 2).
 */
export function EarnTab({ connection }: { connection: PortfolioConnection }) {
  const can = canOn(connection, 'earn')
  if (!can.allowed && can.condition)
    return (
      <InlineAlert tone="info" action={<FixLink condition={can.condition} />}>
        {can.condition.copy}
      </InlineAlert>
    )
  return <EarnPage connectionId={connection.connectionId} embedded />
}

/** Polymarket's Claim tab: the bets that won, paid out in one go. */
export function ClaimTab({ connection }: { connection: PortfolioConnection }) {
  const won = connection.predictions.filter((p) => p.redeemable)
  return <ClaimBanner positions={won} />
}
