'use client'

import type { WalletClient } from 'viem'
import { polygon } from 'viem/chains'
import { PlainError } from '@/lib/api'
import { API_ORIGIN } from '@/lib/config'

/**
 * The Polymarket account owner's own client in the browser: their wallet
 * signs (trading-key approvals, claims), and Sōba's server adds the builder
 * headers Polymarket's gasless Relayer asks for. The SDK loads only when used.
 */
export async function polymarketOwnerClient(
  walletClient: WalletClient | undefined,
  switchChain: (args: { chainId: number }) => Promise<unknown>,
  /** The Polymarket wallet that holds the positions (the connection's account). */
  account: string,
) {
  if (!walletClient) throw new PlainError('Connect your wallet first.')
  await switchChain({ chainId: polygon.id })
  const [{ createSecureClient, remoteBuilderSigning }, { signerFrom }] = await Promise.all([
    import('@polymarket/client'),
    import('@polymarket/client/viem'),
  ])
  return createSecureClient({
    signer: signerFrom(walletClient),
    // Always the account we read: otherwise the SDK would use (and could
    // create) a new Deposit Wallet instead of the one holding the positions.
    wallet: account,
    apiKey: remoteBuilderSigning({
      url: `${API_ORIGIN}/api/connections/polymarket/builder-sign`,
      credentials: 'include',
    }),
  })
}
