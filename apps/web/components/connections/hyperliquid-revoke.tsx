'use client'

import { ExchangeClient, HttpTransport } from '@nktkas/hyperliquid'
import { useState } from 'react'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { useAccount, useWalletClient } from 'wagmi'
import { openWallet } from '@/components/providers/wallet-provider'
import { CommandButton } from '@/components/ui/command-button'
import type { ConnectionDto } from '@/lib/api'
import { friendlyError, PlainError } from '@/lib/api'
import { shortAddress } from '@/lib/venues'

/** The throwaway agent that replaces Sōba's lives this long, then lapses too. */
const REPLACEMENT_TTL_MS = 60_000

/**
 * Disconnecting deletes Sōba's agent key; this also cancels its approval on
 * Hyperliquid. Hyperliquid drops a named agent when the owner approves another
 * with the same name, so the wallet signs one approval for a throwaway address
 * (no one holds its key) that expires a minute later.
 */
export function HyperliquidRevoke({
  connection,
  disabled,
  onRevoked,
}: {
  connection: ConnectionDto
  disabled: boolean
  onRevoked: () => void
}) {
  const { address, isConnected } = useAccount()
  const { data: walletClient } = useWalletClient()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const owner = connection.accountRef.toLowerCase()

  async function revoke() {
    setNote(null)
    if (!isConnected || !address || !walletClient) {
      setNote(`Connect the wallet that owns ${shortAddress(owner)}, then press again.`)
      await openWallet('Connect')
      return
    }
    try {
      if (address.toLowerCase() !== owner) {
        throw new PlainError(
          `Switch your wallet to ${shortAddress(owner)}: it owns this Hyperliquid account.`,
        )
      }
      setBusy(true)
      const exchange = new ExchangeClient({
        transport: new HttpTransport({ isTestnet: connection.mode === 'test' }),
        wallet: walletClient,
      })
      const throwaway = privateKeyToAccount(generatePrivateKey()).address
      const name = connection.meta.agentName ?? 'soba'
      await exchange.approveAgent({
        agentAddress: throwaway,
        agentName: `${name} valid_until ${Date.now() + REPLACEMENT_TTL_MS}`,
      })
      onRevoked()
    } catch (err) {
      setNote(friendlyError(err, 'Hyperliquid didn’t accept the change. You can still disconnect.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <CommandButton
        size="sm"
        onClick={() => void revoke()}
        disabled={disabled || busy}
        className="bg-down text-on-down hover:bg-down/90"
      >
        {busy ? 'Sign in your wallet…' : 'Disconnect and revoke'}
      </CommandButton>
      {note && (
        <p role="alert" className="basis-full text-[13px] text-body">
          {note}
        </p>
      )}
    </>
  )
}
