'use client'

import { useState } from 'react'
import { useDisconnect } from 'wagmi'
import { openWallet } from '@/components/providers/wallet-provider'
import { cn } from '@/lib/utils'
import { shortAddress } from '@/lib/venues'

/**
 * The wallet this page is using, with the two things people need next to it:
 * use another one, or disconnect. Switching disconnects first, so the wallet
 * asks which account to share again (MetaMask shows its account list) and
 * the picker offers every wallet, instead of quietly reusing the same one.
 */
export function ConnectedWallet({ address, className }: { address: string; className?: string }) {
  const { disconnectAsync } = useDisconnect()
  const [busy, setBusy] = useState(false)

  const leave = async (thenConnect: boolean) => {
    setBusy(true)
    try {
      await disconnectAsync().catch(() => {})
      if (thenConnect) await openWallet('Connect')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      <span className="font-mono text-sm text-body" title={address}>
        {shortAddress(address)}
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void leave(true)}
        className="text-sm text-accent-ink underline-offset-4 hover:underline disabled:opacity-50"
      >
        Switch wallet
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void leave(false)}
        className="text-sm text-muted-ink underline-offset-4 hover:text-body hover:underline disabled:opacity-50"
      >
        Disconnect
      </button>
    </div>
  )
}

/** Use another wallet: the same switch, as a button (an error's way out). */
export function SwitchWalletButton({
  className,
  label = 'Use another wallet',
}: {
  className?: string
  label?: string
}) {
  const { disconnectAsync } = useDisconnect()
  return (
    <button
      type="button"
      onClick={() =>
        void disconnectAsync()
          .catch(() => {})
          .then(() => openWallet('Connect'))
      }
      className={className}
    >
      {label}
    </button>
  )
}
