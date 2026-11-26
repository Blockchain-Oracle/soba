import type { VenueId } from '@soba/core'

/**
 * Step-by-step key instructions per exchange and mode, written from each
 * exchange's own help pages and API docs (checked 2026-11-23); UI labels are
 * quoted only where the exchange publishes them. The server re-checks every key
 * with the exchange, so these are guidance, not the safety net.
 */

export type ExchangeVenue = 'binance' | 'bybit' | 'okx' | 'coinbase'

export function isExchangeVenue(id: VenueId): id is ExchangeVenue {
  return id === 'binance' || id === 'bybit' || id === 'okx' || id === 'coinbase'
}

export type GuideStep =
  | { kind: 'open'; title: string; detail: string; url: string; linkLabel?: string }
  | { kind: 'permissions'; title: string; detail: string; on: string[]; off: string[] }
  /** Shows Sōba's IP with a copy button. */
  | { kind: 'ip'; title: string; detail: string }
  | { kind: 'note'; title: string; detail: string }

interface ModeGuide {
  /** Shown under the mode switch for Live. Test uses the venue's own note. */
  liveNote: string
  steps: GuideStep[]
}

export interface ExchangeGuide {
  fields: { apiKey: string; secret: string }
  passphrase?: string
  multilineSecret?: boolean
  secretPlaceholder?: string
  live: ModeGuide
  test: ModeGuide
}

export const EXCHANGE_GUIDES: Record<ExchangeVenue, ExchangeGuide> = {
  binance: {
    fields: { apiKey: 'API Key', secret: 'Secret Key' },
    live: {
      liveNote:
        'Live uses your real Binance futures account. Every order still needs your tap on the glasses.',
      steps: [
        {
          kind: 'open',
          title: 'Create an API key',
          detail:
            'Profile → Account → API Management → Create API → System generated. Name it “Sōba”. Binance asks for 2FA, ID verification and a first deposit before it allows keys.',
          url: 'https://www.binance.com/en/my/settings/api-management',
        },
        {
          kind: 'ip',
          title: 'Lock it to Sōba first',
          detail:
            'Edit restrictions → “Restrict access to trusted IPs only (Recommended)”, paste this address, Confirm. Binance only lets IP-locked keys trade.',
        },
        {
          kind: 'permissions',
          title: 'Turn on futures',
          detail: 'Your futures account must already be open when you create the key.',
          on: ['Enable Reading', 'Enable Futures'],
          off: [
            'Enable Withdrawals',
            'Enable Spot & Margin Trading',
            'Enable Margin Loan, Repay & Transfer',
            'Permits Universal Transfer',
          ],
        },
      ],
    },
    test: {
      liveNote: '',
      steps: [
        {
          kind: 'open',
          title: 'Create a Demo Trading key',
          detail:
            'Sign in at demo.binance.com, then the account icon (top right) → API Management → Create API. Name it “Sōba”.',
          url: 'https://demo.binance.com/en/my/settings/api-management',
        },
        {
          kind: 'note',
          title: 'No IP lock needed',
          detail:
            'A demo key only touches demo money. If Binance shows permission boxes, keep futures on and withdrawals off.',
        },
      ],
    },
  },

  bybit: {
    fields: { apiKey: 'API Key', secret: 'API Secret' },
    live: {
      liveNote: 'Live uses your real Bybit account. Every order still needs your tap on the glasses.',
      steps: [
        {
          kind: 'open',
          title: 'Create an API key',
          detail:
            'Profile icon → API → Create New Key → System-generated API Keys. For usage, pick your own API trading, not “Connect to Third-Party Applications”. Name it “Sōba”.',
          url: 'https://www.bybit.com/app/user/api-management',
        },
        {
          kind: 'permissions',
          title: 'Choose Read-Write and tick',
          detail: 'Leave every Wallet box empty.',
          on: ['Read-Write', 'Contracts: Orders, Positions', 'Unified Trading: Trade'],
          off: [
            'Wallet: Account Transfer',
            'Wallet: Subaccount Transfer',
            'Withdrawal',
            'Exchange, Spot, Earn',
          ],
        },
        {
          kind: 'ip',
          title: 'Lock it to Sōba',
          detail:
            'Choose “Only IPs with permissions granted are allowed to access the OpenAPI” and paste this address. Keys without an IP expire after 3 months.',
        },
      ],
    },
    test: {
      liveNote: '',
      steps: [
        {
          kind: 'open',
          title: 'Switch to Demo Trading',
          detail:
            'Profile icon → Demo Trading. Still in Demo Trading, open profile icon → API → Create New Key. Demo is a separate account with its own keys.',
          url: 'https://www.bybit.com/app/user/api-management',
        },
        {
          kind: 'permissions',
          title: 'Choose Read-Write and tick',
          detail: 'Demo starts with 50,000 USDT of practice money.',
          on: ['Read-Write', 'Contracts: Orders, Positions', 'Unified Trading: Trade'],
          off: ['Every Wallet box'],
        },
        { kind: 'note', title: 'No IP lock needed', detail: 'Demo money isn’t real.' },
      ],
    },
  },

  okx: {
    fields: { apiKey: 'API key', secret: 'Secret key' },
    passphrase: 'Passphrase',
    live: {
      liveNote:
        'Live uses your real OKX account. OKX requires ID verification (KYC level 2) for orders placed through an API. Every order still needs your tap on the glasses.',
      steps: [
        {
          kind: 'open',
          title: 'Create a new API key',
          detail:
            'Profile → API and connections → Create API key. Name it “Sōba”. Make a fresh key: older trading keys were given Transfer automatically. Keys from the EEA and US sites work too.',
          url: 'https://www.okx.com/account/my-api',
        },
        {
          kind: 'permissions',
          title: 'Tick Read and Trade only',
          detail: 'Set a passphrase and keep it: OKX can’t show it again.',
          on: ['Read', 'Trade'],
          off: ['Withdraw', 'Transfer', 'Loan', 'Earn'],
        },
        {
          kind: 'ip',
          title: 'Lock it to Sōba',
          detail:
            'Add this address to the IP allowlist. Trading keys without one are deleted after 14 days unused.',
        },
      ],
    },
    test: {
      liveNote: '',
      steps: [
        {
          kind: 'open',
          title: 'Create a Demo Trading key',
          detail:
            'On OKX: Trade → Demo Trading → Personal Center → Demo Trading API → Create Demo Trading API Key.',
          url: 'https://www.okx.com',
          linkLabel: 'OKX',
        },
        {
          kind: 'permissions',
          title: 'Tick Read and Trade',
          detail: 'Set a passphrase you’ll paste below.',
          on: ['Read', 'Trade'],
          off: ['Withdraw'],
        },
        {
          kind: 'note',
          title: 'No IP lock needed',
          detail: 'Demo keys never expire and only touch demo money.',
        },
      ],
    },
  },

  coinbase: {
    fields: { apiKey: 'API key name or ID', secret: 'Private key' },
    multilineSecret: true,
    secretPlaceholder: 'Paste the private key, or the whole key file',
    live: {
      liveNote:
        'Sōba reads your Coinbase portfolio, and with Trade it buys and sells spot when you confirm. Nothing ever leaves Coinbase.',
      steps: [
        {
          kind: 'open',
          title: 'Create a Secret API key',
          detail: 'In the Coinbase Developer Platform: Secret API Keys → Create API key. Nickname it “Sōba”.',
          url: 'https://portal.cdp.coinbase.com/api-keys/secret',
        },
        {
          kind: 'permissions',
          title: 'Tick View, and Trade to buy and sell',
          detail: 'Under API restrictions. View alone keeps it read-only. Either signature algorithm works.',
          on: ['View', 'Trade'],
          off: ['Transfer'],
        },
        {
          kind: 'ip',
          title: 'Optional: lock it to Sōba',
          detail: 'If you untick “Allow requests from any IP address”, add this address.',
        },
        {
          kind: 'note',
          title: 'Copy both parts',
          detail:
            'Coinbase shows the key name (or ID) and the private key. Copy both before closing the window.',
        },
      ],
    },
    test: { liveNote: '', steps: [] },
  },
}
