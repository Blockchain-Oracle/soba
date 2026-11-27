'use client'

import { type Mode, VENUES, type VenueId } from '@soba/core'
import { ExchangeConnect } from '@/components/connections/exchange-connect'
import { HyperliquidConnect } from '@/components/connections/hyperliquid-connect'
import { PolymarketConnect } from '@/components/connections/polymarket-connect'
import { WalletConnect } from '@/components/connections/wallet-connect'
import { WalletProvider, walletsEnabled } from '@/components/providers/wallet-provider'
import { InlineAlert } from '@/components/ui/inline-alert'
import { isExchangeVenue } from '@/lib/exchange-guides'

/**
 * One app's connect steps, inside the connect dialog. Loaded only when an app
 * is picked, so the wallet kit (AppKit, wagmi) never weighs on other pages.
 * Each app's own steps are rebuilt in R6-4 (`34-connect-flows.md`).
 */
export default function ConnectFlow({
  venue,
  mode,
  onDone,
}: {
  venue: VenueId
  mode: Mode
  /** Done; `filed` is where it landed when the app decided (an exchange key's own account type). */
  onDone: (filed?: Mode) => void
}) {
  if (isExchangeVenue(venue))
    return <ExchangeConnect key={`${venue}-${mode}`} venue={venue} mode={mode} onDone={onDone} />
  if (!walletsEnabled)
    return <InlineAlert tone="error">{VENUES[venue].name} can’t be connected right now.</InlineAlert>
  return (
    <WalletProvider>
      {venue === 'gram' || venue === 'trust' ? (
        <WalletConnect key={`${venue}-${mode}`} venue={venue} mode={mode} onDone={onDone} />
      ) : venue === 'hyperliquid' ? (
        <HyperliquidConnect mode={mode} onDone={onDone} />
      ) : (
        <PolymarketConnect mode={mode} onDone={onDone} />
      )}
    </WalletProvider>
  )
}
