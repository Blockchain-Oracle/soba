'use client'

import { createAppKit } from '@reown/appkit/react'
import { type ReactNode, useEffect } from 'react'
import { type Config, WagmiProvider } from 'wagmi'
import { reownProjectId, wagmiAdapter, walletNetworks } from '@/lib/wallet-config'
import { setWalletPickerOpenCheck } from '@/lib/wallet-picker'

/**
 * Wallets (Reown AppKit + wagmi), loaded only by the pages that use one:
 * sign-in, link, Apps and Settings. Everything else stays light.
 */
/**
 * The AppKit instance, in the browser only (it never exists on the server).
 * Components call its methods from handlers and effects rather than through
 * AppKit's hooks, which throw while a page renders on the server.
 */
export const appKit =
  wagmiAdapter && typeof window !== 'undefined'
    ? createAppKit({
        adapters: [wagmiAdapter],
        projectId: reownProjectId,
        networks: walletNetworks,
        metadata: {
          name: 'Sōba',
          description: 'Your trading session on Even G2 glasses',
          url: window.location.origin,
          icons: [`${window.location.origin}/apple-icon`],
        },
        // A wallet on any network can sign in or approve: Sōba never asks people to
        // switch networks just to sign a message (only Polymarket's own signing needs Polygon).
        allowUnsupportedChain: true,
        themeMode: 'light',
        themeVariables: { '--apkt-accent': '#0a7449', '--apkt-border-radius-master': '3px' },
        features: { analytics: false, email: false, socials: false, swaps: false, onramp: false },
      })
    : null

// Panels ask this before closing on Escape (lib/wallet-picker).
if (appKit) setWalletPickerOpenCheck(() => appKit.isOpen())

/** The wallet picker in Sōba's one theme: dark, with the render's mint-green as its accent. */
function WalletThemeSync() {
  useEffect(() => {
    appKit?.setThemeMode('dark')
    appKit?.setThemeVariables({ '--apkt-accent': '#86d9a6' })
  }, [])
  return null
}

/** Open the wallet picker (connect, or the account view when connected). Browser only. */
export async function openWallet(view?: 'Connect' | 'Account'): Promise<void> {
  await appKit?.open(view ? { view } : undefined)
}

/** True when this server has a WalletConnect project id (wallet features are on). */
export const walletsEnabled = Boolean(wagmiAdapter)

export function WalletProvider({ children }: { children: ReactNode }) {
  if (!wagmiAdapter) return <>{children}</>
  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig as Config}>
      <WalletThemeSync />
      {children}
    </WagmiProvider>
  )
}
