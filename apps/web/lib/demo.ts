/**
 * /demo's content: the films (played from YouTube once published) and every
 * Hyperliquid Testnet transaction Sōba sent.
 */

export interface Film {
  key: string
  title: string
  /** The YouTube video id ("XLl5Exzo3KI"). */
  videoId: string
  /** "2:58". */
  length: string
  blurb: string
  /** Moments to jump to, in seconds from the start. */
  chapters: { at: number; title: string }[]
}

/** The published films, first one plays by default. Add the walkthrough here once it is on YouTube. */
export const PUBLISHED: Film[] = []

/** "1:05" from seconds. */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** The account Sōba traded on, on Hyperliquid Testnet. */
export const TESTNET_ACCOUNT = '0x18fb4f6679dcb927ef70b3b9be8b0440e7836b78'

export const testnetAddressUrl = (address: string) =>
  `https://app.hyperliquid-testnet.xyz/explorer/address/${address}`
export const testnetTxUrl = (hash: string) => `https://app.hyperliquid-testnet.xyz/explorer/tx/${hash}`

export interface TestnetFill {
  /** "19:01", UTC. */
  at: string
  coin: 'BTC' | 'ETH'
  action: 'Open' | 'Close'
  side: 'long' | 'short'
  size: string
  price: string
  hash: string
}

/** The two Testnet runs (27 Nov 2026, UTC), sent through Sōba's own trade path; each fill with its transaction. */
export const TESTNET_RUNS: { title: string; note: string; fills: TestnetFill[] }[] = [
  {
    title: 'Run 1 · 19:01–19:02',
    note: 'A BTC long with its stop and target, an ETH short with a stop, a limit left resting, leverage 5x to 3x, half closed, then all closed.',
    fills: [
      {
        at: '19:01',
        coin: 'BTC',
        action: 'Open',
        side: 'long',
        size: '0.00195',
        price: '61,284',
        hash: '0xd9931b3263e35c0edb0c042f24340e0000ce3317fee67ae07d5bc68522e735f9',
      },
      {
        at: '19:01',
        coin: 'ETH',
        action: 'Open',
        side: 'short',
        size: '0.0357',
        price: '1,676.6',
        hash: '0x0da65799268630e80f20042f2434660102006f7ec1894fbab16f02ebe58a0ad2',
      },
      {
        at: '19:02',
        coin: 'BTC',
        action: 'Close',
        side: 'long',
        size: '0.00097',
        price: '61,242',
        hash: '0x6f55a4ba03f8529c70cf042f24353b010800bc9f9efb716e131e500cc2fc2c87',
      },
      {
        at: '19:02',
        coin: 'ETH',
        action: 'Close',
        side: 'short',
        size: '0.0357',
        price: '1,680',
        hash: '0xff21f6c151ffb0c0009b042f2435b50106000ea6ecf2cf93a2eaa21410f38aab',
      },
      {
        at: '19:02',
        coin: 'BTC',
        action: 'Close',
        side: 'long',
        size: '0.00098',
        price: '61,278',
        hash: '0x3ab8b198807c710f3c32042f2435e4010300c97e1b7f8fe1de815ceb3f704af9',
      },
    ],
  },
  {
    title: 'Run 2 · 19:05',
    note: 'A BTC long whose stop and target were both moved, an ETH limit rested and cancelled, then all closed.',
    fills: [
      {
        at: '19:05',
        coin: 'BTC',
        action: 'Open',
        side: 'long',
        size: '0.00195',
        price: '61,322',
        hash: '0xeeec4ff937328ba8f066042f243ccd01020067ded235aa7a92b4fb4bf6366593',
      },
      {
        at: '19:05',
        coin: 'BTC',
        action: 'Close',
        side: 'long',
        size: '0.00195',
        price: '61,271',
        hash: '0x90ca89101d6159549244042f243e79010100a0f5b864782634933462dc65333f',
      },
    ],
  },
]

/** "0xd9931b…35f9". */
export const shortHash = (hash: string) => `${hash.slice(0, 8)}…${hash.slice(-4)}`
