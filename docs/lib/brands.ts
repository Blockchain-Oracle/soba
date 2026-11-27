import type { Brand } from '@/components/logo-cloud'

/** The eight apps Sōba connects (packages/core/src/venues.ts), in the app's own order, with the app's own marks. */
export const APPS: Brand[] = [
  { name: 'Hyperliquid', logo: 'hyperliquid.png' },
  { name: 'Polymarket', logo: 'polymarket.png' },
  { name: 'Gram Wallet', logo: 'gram.png' },
  { name: 'Trust Wallet', logo: 'trust.svg' },
  { name: 'Binance', logo: 'binance.svg' },
  { name: 'Bybit', logo: 'bybit.jpg' },
  { name: 'OKX', logo: 'okx.png' },
  { name: 'Coinbase', logo: 'coinbase.svg' },
]

/** What Sōba is built with, beyond the apps. */
export const SERVICES: Brand[] = [
  ...APPS,
  { name: 'Telegram', logo: 'telegram.svg' },
  { name: 'OpenAI', logo: 'openai.svg', tile: true },
  { name: 'ElevenLabs', logo: 'elevenlabs.svg', tile: true },
  { name: 'TON Connect', logo: 'ton.svg' },
  { name: 'WalletConnect', logo: 'walletconnect.svg' },
  { name: 'PostgreSQL', logo: 'postgresql.svg', tile: true },
  { name: 'Resend', logo: 'resend.svg', tile: true },
]
