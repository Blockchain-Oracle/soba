import { type AppKitNetwork, arbitrum, arbitrumSepolia, polygon, polygonAmoy } from '@reown/appkit/networks'
import { WagmiAdapter } from '@reown/appkit-adapter-wagmi'
import { cookieStorage, createStorage } from 'wagmi'

/**
 * WalletConnect / Reown AppKit config, shared by server and client (no
 * 'use client'). Networks: Arbitrum for Hyperliquid approvals (any EVM chain
 * can sign them), Polygon for Polymarket, plus their testnets for Test mode.
 */
export const reownProjectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID ?? ''

export const walletNetworks: [AppKitNetwork, ...AppKitNetwork[]] = [
  arbitrum,
  arbitrumSepolia,
  polygon,
  polygonAmoy,
]

export const wagmiAdapter = reownProjectId
  ? new WagmiAdapter({
      storage: createStorage({ storage: cookieStorage }),
      ssr: true,
      projectId: reownProjectId,
      networks: walletNetworks,
    })
  : null
