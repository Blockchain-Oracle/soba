import type { Mode } from '@soba/core'
import {
  arbitrum,
  arbitrumSepolia,
  base,
  baseSepolia,
  bsc,
  bscTestnet,
  type Chain,
  mainnet,
  polygon,
  polygonAmoy,
  sepolia,
} from 'viem/chains'

/**
 * The EVM networks a wallet's balances are read on and sends can go to. Live
 * is five mainnets; Practice is their testnets. RPCs are keyless public nodes
 * (two per chain, tried in order; each answered with the right chain id on
 * 2026-11-24). Token addresses: Circle's published USDC
 * list and Tether's USDT, checked on-chain 2026-11-24; decimals are read from
 * the token itself. Testnets carry USDC only (USDT has no canonical testnet).
 */
export interface WalletChain {
  key: string
  name: string
  chain: Chain
  rpcs: string[]
  /** The chain's own coin, priced by its symbol. */
  native: string
  tokens: { symbol: string; address: `0x${string}` }[]
}

const USDC = 'USDC'
const USDT = 'USDT'

const LIVE: WalletChain[] = [
  {
    key: 'ethereum',
    name: 'Ethereum',
    chain: mainnet,
    rpcs: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'],
    native: 'ETH',
    tokens: [
      { symbol: USDC, address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
      { symbol: USDT, address: '0xdAC17F958D2ee523a2206206994597C13D831ec7' },
    ],
  },
  {
    key: 'base',
    name: 'Base',
    chain: base,
    rpcs: ['https://base-rpc.publicnode.com', 'https://mainnet.base.org'],
    native: 'ETH',
    tokens: [{ symbol: USDC, address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' }],
  },
  {
    key: 'arbitrum',
    name: 'Arbitrum',
    chain: arbitrum,
    rpcs: ['https://arbitrum-one-rpc.publicnode.com', 'https://arb1.arbitrum.io/rpc'],
    native: 'ETH',
    tokens: [
      { symbol: USDC, address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831' },
      { symbol: USDT, address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9' },
    ],
  },
  {
    key: 'polygon',
    name: 'Polygon',
    chain: polygon,
    rpcs: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org'],
    native: 'POL',
    tokens: [
      { symbol: USDC, address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359' },
      { symbol: USDT, address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F' },
    ],
  },
  {
    key: 'bnb',
    name: 'BNB Chain',
    chain: bsc,
    rpcs: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org'],
    native: 'BNB',
    tokens: [
      { symbol: USDC, address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d' },
      { symbol: USDT, address: '0x55d398326f99059fF775485246999027B3197955' },
    ],
  },
]

const TEST: WalletChain[] = [
  {
    key: 'sepolia',
    name: 'Sepolia',
    chain: sepolia,
    rpcs: ['https://ethereum-sepolia-rpc.publicnode.com', 'https://sepolia.gateway.tenderly.co'],
    native: 'ETH',
    tokens: [{ symbol: USDC, address: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' }],
  },
  {
    key: 'base-sepolia',
    name: 'Base Sepolia',
    chain: baseSepolia,
    rpcs: ['https://base-sepolia-rpc.publicnode.com', 'https://sepolia.base.org'],
    native: 'ETH',
    tokens: [{ symbol: USDC, address: '0x036CbD53842c5426634e7929541eC2318f3dCF7e' }],
  },
  {
    key: 'arbitrum-sepolia',
    name: 'Arbitrum Sepolia',
    chain: arbitrumSepolia,
    rpcs: ['https://arbitrum-sepolia-rpc.publicnode.com', 'https://sepolia-rollup.arbitrum.io/rpc'],
    native: 'ETH',
    tokens: [{ symbol: USDC, address: '0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d' }],
  },
  {
    key: 'amoy',
    name: 'Polygon Amoy',
    chain: polygonAmoy,
    rpcs: ['https://polygon-amoy-bor-rpc.publicnode.com', 'https://polygon-amoy.drpc.org'],
    native: 'POL',
    tokens: [{ symbol: USDC, address: '0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582' }],
  },
  {
    key: 'bnb-testnet',
    name: 'BNB testnet',
    chain: bscTestnet,
    rpcs: ['https://bsc-testnet-rpc.publicnode.com', 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'],
    native: 'BNB',
    tokens: [{ symbol: USDC, address: '0x64544969ed7EBf5f083679233325356EbE738930' }],
  },
]

export function walletChains(mode: Mode): WalletChain[] {
  return mode === 'live' ? LIVE : TEST
}

/** Each mainnet's testnet: a contact saved for "Base" sends on Base Sepolia in Practice. */
const PRACTICE_OF: Record<string, string> = {
  ethereum: 'sepolia',
  base: 'base-sepolia',
  arbitrum: 'arbitrum-sepolia',
  polygon: 'amoy',
  bnb: 'bnb-testnet',
}

/** The chain a contact's network means in a mode (contacts are saved with the mainnet name). */
export function chainForMode(key: string, mode: Mode): WalletChain | undefined {
  return chainByKey(mode === 'live' ? key : (PRACTICE_OF[key] ?? key))
}

/** The networks a contact can be saved for, as people know them. */
export const CONTACT_CHAINS = LIVE.map((c) => ({
  key: c.key,
  name: c.name,
  native: c.native,
  tokens: c.tokens.map((t) => t.symbol),
}))

export function chainByKey(key: string): WalletChain | undefined {
  return [...LIVE, ...TEST].find((c) => c.key === key)
}

/** The CAIP-2 id WalletConnect uses ("eip155:8453"). */
export function caip(chain: WalletChain): string {
  return `eip155:${chain.chain.id}`
}

export function explorerTxUrl(chain: WalletChain, hash: string): string | null {
  const url = chain.chain.blockExplorers?.default.url
  return url ? `${url}/tx/${hash}` : null
}
