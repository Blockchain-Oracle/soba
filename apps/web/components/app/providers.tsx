'use client'

import { createAppKit } from '@reown/appkit/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { type Config, cookieToInitialState, WagmiProvider } from 'wagmi'
import { reownProjectId, wagmiAdapter, walletNetworks } from '@/lib/wallet-config'

if (wagmiAdapter && typeof window !== 'undefined') {
  createAppKit({
    adapters: [wagmiAdapter],
    projectId: reownProjectId,
    networks: walletNetworks,
    metadata: {
      name: 'Sōba',
      description: 'Your trading session on Even G2 glasses',
      url: window.location.origin,
      icons: [`${window.location.origin}/icon.png`],
    },
    themeMode: 'dark',
    themeVariables: { '--apkt-accent': '#9dff70', '--apkt-border-radius-master': '2px' },
    features: { analytics: false, email: false, socials: false, swaps: false, onramp: false },
  })
}

/** React Query for API data, plus wallet providers when WalletConnect is configured. */
export function AppProviders({ children, cookies }: { children: ReactNode; cookies: string | null }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: true } } }),
  )

  if (!wagmiAdapter) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
  const config = wagmiAdapter.wagmiConfig as Config
  return (
    <WagmiProvider config={config} initialState={cookieToInitialState(config, cookies)}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  )
}
