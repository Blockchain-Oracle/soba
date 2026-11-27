import type { VenueId } from '@soba/core'

/**
 * How to make a key, per exchange and account type, from each exchange's own
 * help pages and API docs (`context/product-fidelity/11-connect-exchanges.md`
 * §6.2, checked 2026-11-26). The user's pick only chooses these instructions:
 * the server tries the key and files it under the account type that accepts
 * it, and re-checks every permission, so this is guidance, not the safety net.
 */

export type ExchangeVenue = 'binance' | 'bybit' | 'okx' | 'coinbase'

export function isExchangeVenue(id: VenueId): id is ExchangeVenue {
  return id === 'binance' || id === 'bybit' || id === 'okx' || id === 'coinbase'
}

export interface AccountGuide {
  /** The exchange page to open; `path` is the clicks once there (behind "Where to click"). */
  open: { label: string; url: string; path: string }
  /** Boxes to tick on the key. */
  tick: string[]
  /** Boxes to leave off. */
  leaveOff: string[]
  /** Locking the key to Sōba's IP: needed to trade, or optional and what happens without it. */
  ip?: { required: boolean; why: string }
  /** Short lines that matter while making the key. */
  notes?: string[]
}

export interface ExchangeGuide {
  fields: { apiKey: string; secret: string }
  passphrase?: string
  multilineSecret?: boolean
  secretPlaceholder?: string
  real: AccountGuide
  /** The exchange's own practice account ("Demo Trading"); none for Coinbase. */
  demo?: AccountGuide
}

export const EXCHANGE_GUIDES: Record<ExchangeVenue, ExchangeGuide> = {
  binance: {
    fields: { apiKey: 'API Key', secret: 'Secret Key' },
    real: {
      open: {
        label: 'Create a Binance API key',
        url: 'https://www.binance.com/en/my/settings/api-management',
        path: 'Profile → Account → API Management → Create API → System generated. Name it “Sōba”. Binance asks for 2FA, a verified ID and one deposit first.',
      },
      tick: ['Enable Reading', 'Enable Futures', 'Enable Spot & Margin Trading (for swaps)'],
      leaveOff: ['Enable Withdrawals', 'Enable Margin Loan, Repay & Transfer', 'Permits Internal Transfer'],
      ip: {
        required: true,
        why: 'Edit restrictions → trusted IPs only. Without it, Binance keys can only read.',
      },
      notes: ['Futures can’t be ticked on a key older than your Futures account: make a new key.'],
    },
    demo: {
      open: {
        label: 'Open Binance Demo Trading',
        url: 'https://demo.binance.com/en/my/settings/api-management',
        path: 'Sign in with your Binance login → account icon (top right) → API Management → Create API. Name it “Sōba”.',
      },
      tick: ['Futures (if shown)'],
      leaveOff: ['Withdrawals'],
      notes: ['Binance shows the Secret Key only once: copy it now.'],
    },
  },

  bybit: {
    fields: { apiKey: 'API Key', secret: 'API Secret' },
    real: {
      open: {
        label: 'Create a Bybit API key',
        url: 'https://www.bybit.com/app/user/api-management',
        path: 'On the website, outside Demo Trading: avatar → API → Create New Key → System-generated → for your own API use (not third-party apps) → Read-Write. Name it “Sōba”.',
      },
      tick: ['Read-Write', 'Contracts: Orders, Positions', 'Spot trade (for swaps)'],
      leaveOff: ['Withdrawal', 'Wallet: Account Transfer', 'Wallet: Subaccount Transfer'],
      ip: { required: false, why: 'Without it, Bybit expires the key after 90 days.' },
      notes: ['The top bar must show your real account, not Demo Trading.'],
    },
    demo: {
      open: {
        label: 'Open Bybit',
        url: 'https://www.bybit.com/app/user/api-management',
        path: 'Avatar → Demo Trading. Then, still in Demo Trading: avatar → API → Create New Key → System-generated → for your own API use → Read-Write.',
      },
      tick: ['Read-Write', 'Contracts: Orders, Positions', 'Spot trade (for swaps)'],
      leaveOff: ['Withdrawal', 'Transfers'],
      notes: [
        'The top bar must say Demo Trading while you make it.',
        'Not testnet.bybit.com: its keys don’t work here.',
      ],
    },
  },

  okx: {
    fields: { apiKey: 'API key', secret: 'Secret key' },
    passphrase: 'Passphrase',
    real: {
      open: {
        label: 'Create an OKX API key',
        url: 'https://www.okx.com/account/my-api',
        path: 'Profile → API and connections → Create API key. Name it “Sōba”. Keys from the EEA and US sites work too.',
      },
      tick: ['Read', 'Trade'],
      leaveOff: ['Withdraw', 'Transfer', 'Loan', 'Earn'],
      ip: { required: false, why: 'Without it, OKX deletes a trading key after 14 idle days.' },
      notes: [
        'Set a passphrase and keep it: OKX can’t show it again.',
        'OKX needs ID verification level 2 before it takes orders from an app.',
      ],
    },
    demo: {
      open: {
        label: 'Open OKX',
        url: 'https://www.okx.com',
        path: 'Trade → Demo Trading → Personal Center → Demo Trading API → Create Demo Trading API Key.',
      },
      tick: ['Read', 'Trade'],
      leaveOff: ['Withdraw'],
      notes: ['Set a passphrase: you’ll paste it here.', 'Demo keys never expire.'],
    },
  },

  coinbase: {
    fields: { apiKey: 'Key name or ID', secret: 'Private key' },
    multilineSecret: true,
    secretPlaceholder: 'Paste the private key, or the whole key file',
    real: {
      open: {
        label: 'Create a Coinbase API key',
        url: 'https://portal.cdp.coinbase.com/api-keys/secret',
        path: 'Secret API Keys → Create API key → Advanced Settings → Coinbase App & Advanced Trade: pick the portfolio. Nickname it “Sōba”.',
      },
      tick: ['View', 'Trade', 'ECDSA'],
      leaveOff: ['Transfer'],
      ip: { required: false, why: 'Only if you untick “Allow requests from any IP address”.' },
      notes: ['Copy the key name and the private key, or download the key file.'],
    },
  },
}
