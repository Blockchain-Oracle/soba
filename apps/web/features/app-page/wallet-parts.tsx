'use client'

import { HyperliquidRevoke } from '@/components/connections/hyperliquid-revoke'
import { PolymarketTrading } from '@/components/connections/polymarket-trading'
import { WalletProvider } from '@/components/providers/wallet-provider'
import type { ConnectionDto } from '@/lib/api'

/**
 * The settings parts that sign with the user's browser wallet (Polymarket
 * trading on/off, revoking Sōba's Hyperliquid approval). Loaded only on those
 * apps' Settings tabs, so the wallet kit never weighs on other pages.
 */
export default function WalletParts({
  part,
  connection,
  disabled = false,
  onRevoked,
}: {
  part: 'polymarket-trading' | 'hyperliquid-revoke'
  connection: ConnectionDto
  disabled?: boolean
  onRevoked?: () => void
}) {
  return (
    <WalletProvider>
      {part === 'polymarket-trading' ? (
        <PolymarketTrading connection={connection} />
      ) : (
        <HyperliquidRevoke connection={connection} disabled={disabled} onRevoked={() => onRevoked?.()} />
      )}
    </WalletProvider>
  )
}
