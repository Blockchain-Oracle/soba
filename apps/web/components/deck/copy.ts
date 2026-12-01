import type { VenueId } from '@soba/core'

/**
 * The pitch's words: what each slide says, and what is said over it.
 *
 * Sources for every figure on screen:
 * - The 10 October 2025 liquidations: CoinGlass's 24-hour count (1,618,240 traders,
 *   $19.13B, "the largest liquidation event in crypto history"), most of it on
 *   Hyperliquid, Bybit and Binance.
 * - The fill on slide 4, the seven Testnet fills, the test count and the size of the
 *   repository: the README's Proof and At a glance sections.
 * - The apps and what each does in Real and Demo: `packages/core/src/venues.ts` and
 *   the README's Built on table.
 */

export interface Note {
  /** When this slide is on screen in the one-minute run, "0:05–0:19". */
  time: string
  /** The seconds this slide ends at, for the pace bar. */
  until: number
  /** What to say. */
  say: string
}

export const DECK = {
  brand: 'Sōba',
  site: 'usesoba.xyz',
  bot: '@soba1_bot',
  keys: '← → to move · N for notes · F for full screen',
  repo: 'https://github.com/Blockchain-Oracle/soba',

  cover: {
    pill: 'Heads Up finalist · Even G2',
    lines: ['Trade with'],
    mid: 'your ',
    plate: 'eyes up.',
    sub: [
      'Sōba puts ',
      ['eight trading apps and Telegram'],
      ' on Even G2 glasses. What needs you shows first. A tap or a sentence acts on it.',
    ],
    stamp: 'Real lens frame · Sōba Home',
    note: {
      time: '0:00–0:05',
      until: 5,
      say: 'Hi, I’m Abu. This is Sōba: trade with your eyes up.',
    },
  },

  problem: {
    pill: '10 October 2025',
    lines: ['1.6M traders', 'liquidated'],
    plate: 'in one day.',
    sub: [
      ['$19 billion'],
      ' in 24 hours, the largest liquidation in crypto’s history, ',
      ['mostly on Hyperliquid, Bybit and Binance.'],
    ],
    moment: ['22:10', 'at dinner'],
    alerts: [
      { venue: 'hyperliquid', app: 'Hyperliquid', text: 'ETH is down 3.1% in 5 minutes' },
      { venue: 'bybit', app: 'Bybit', text: 'Price alert: ETHUSDT crossed 1,640' },
      { venue: 'binance', app: 'Binance', text: 'ETH −3.2% · tap to open the app' },
    ] satisfies readonly { venue: VenueId; app: string; text: string }[],
    caption: ['Your phone says a price moved. ', ['Not which position. Not how close.']],
    stamp: 'A price, not your risk',
    source: 'Source: CoinGlass, 10–11 Oct 2025',
    sourceUrl:
      'https://decrypt.co/343941/bitcoin-ethereum-dogecoin-down-record-19-billion-crypto-liquidations',
    note: {
      time: '0:05–0:19',
      until: 19,
      say: 'Last October, 1.6 million traders were liquidated in a single day, mostly on Hyperliquid, Bybit and Binance. The market doesn’t wait until you’re back at your desk. And your phone only says “ETH moved”, not which position or how close.',
    },
  },

  see: {
    pill: 'At a glance',
    lines: ['What needs you'],
    mid: 'comes ',
    plate: 'first.',
    sub: [
      'Even AI can tell you the price of ETH. ',
      ['Sōba knows your positions on eight apps and shows the one in danger.'],
    ],
    moment: ['08:15', 'hands full'],
    stamp: '4.8% from liquidation · Hyperliquid',
    note: {
      time: '0:19–0:28',
      until: 28,
      say: 'Sōba reads every app you trade on and puts the one thing that needs you on your G2 lens. This short is 4.8% from liquidation.',
    },
  },

  act: {
    pill: 'Read and write',
    lines: ['Say it.', 'Read back.'],
    plate: 'Then sent.',
    sub: [
      'Hold the temple and say ',
      ['“close half my BTC.”'],
      ' The lens reads back the exact numbers. ',
      ['Tap sends. Double-tap cancels.'],
    ],
    moment: ['08:16', 'one tap'],
    steps: ['Say it', 'Read back', 'Sent'],
    stamp: 'Real fill · Hyperliquid Testnet · 0x6f55a4…2c87',
    stampUrl:
      'https://app.hyperliquid-testnet.xyz/explorer/tx/0x6f55a4ba03f8529c70cf042f24353b010800bc9f9efb716e131e500cc2fc2c87',
    note: {
      time: '0:28–0:37',
      until: 37,
      say: 'Then I act: I say “close half my BTC”, it reads the numbers back, I tap, it’s sent. A real order on Hyperliquid Testnet.',
    },
  },

  apps: {
    pill: 'Track 02 · Track 03 · Best Telegram',
    lines: ['Eight apps. Both tracks.'],
    plate: 'All working.',
    groups: [
      {
        label: 'Track 02 · Crypto & DeFi',
        apps: [
          { venue: 'hyperliquid', does: 'Perps and spot: market, limit, stop, TWAP', demo: 'Testnet' },
          { venue: 'polymarket', does: 'Bets: buy, sell, claim, live odds', demo: null },
          { venue: 'gram', does: 'TON: send, swap, stake', demo: 'TON testnet' },
          { venue: 'trust', does: 'Five EVM networks: send, swap, earn', demo: 'Testnets' },
        ],
      },
      {
        label: 'Track 03 · Exchanges & Stocks',
        apps: [
          { venue: 'binance', does: 'Futures and spot, stops, transfers', demo: 'Demo' },
          { venue: 'bybit', does: 'Futures and spot, stops, transfers', demo: 'Demo' },
          { venue: 'okx', does: 'Futures and spot, stops, transfers', demo: 'Demo' },
          { venue: 'coinbase', does: 'Spot buy and sell, trade-only key', demo: null },
        ],
      },
    ] satisfies readonly {
      label: string
      apps: readonly { venue: VenueId; does: string; demo: string | null }[]
    }[],
    real: 'Real',
    telegram: {
      label: 'Best Telegram integration',
      name: '@soba1_bot',
      url: 'https://t.me/soba1_bot',
      does: 'Alerts and receipts when the glasses are off, trade calls copied after a read-back, Ask by voice note.',
    },
    voice: {
      label: 'Voice and AI',
      name: 'One sentence',
      does: 'becomes a read-back on the lens, the website and Telegram. The model never sends anything.',
    },
    note: {
      time: '0:37–0:47',
      until: 47,
      say: 'It covers every app in both tracks, eight of them, on real and demo accounts. Plus a Telegram bot for alerts, receipts and copying trade calls.',
    },
  },

  live: {
    pill: 'Live today',
    lines: ['Built in six days.'],
    plate: 'Live today.',
    cards: [
      {
        kind: 'site',
        title: 'Try it free',
        where: 'usesoba.xyz/try',
        url: 'https://usesoba.xyz/try',
        text: 'One click gives you a funded Hyperliquid Testnet account and glasses in your browser. No\u00a0sign\u2011up.',
      },
      {
        kind: 'telegram',
        title: 'On Telegram',
        where: '@soba1_bot',
        url: 'https://t.me/soba1_bot',
        text: 'Link it once. Alerts, receipts and trade calls arrive with their action attached.',
      },
      {
        kind: 'hub',
        title: 'On Even Hub',
        where: 'Beta · in store review',
        url: 'https://usesoba.xyz/get',
        text: 'G2 owners install the Beta from the Even Realities app today. The store listing is in review.',
      },
      {
        kind: 'safe',
        title: 'Never holds money',
        where: 'No custody · no withdrawals',
        url: 'https://docs.usesoba.xyz/docs/guide/safety',
        text: 'Keys that can withdraw are refused. Your own wallet signs every send.',
      },
    ],
    numbers: [
      ['8', 'apps, Real and Demo', 'https://usesoba.xyz/#apps'],
      [
        '7',
        'Testnet fills on the explorer',
        'https://app.hyperliquid-testnet.xyz/explorer/address/0x18fb4f6679dcb927ef70b3b9be8b0440e7836b78',
      ],
      ['389', 'automated tests', 'https://github.com/Blockchain-Oracle/soba/actions'],
      ['94K', 'lines of TypeScript', 'https://github.com/Blockchain-Oracle/soba'],
    ],
    note: {
      time: '0:47–0:54',
      until: 54,
      say: 'It’s live now. Press Try on usesoba.xyz for a funded demo account, no sign-up. It never holds your money.',
    },
  },

  close: {
    pill: 'In Even Hub store review',
    lines: ['Sōba doesn’t'],
    plate: 'end here.',
    sub: ['On Even Hub in Beta, ', ['in store review now.'], ' Next: every G2 owner’s glasses.'],
    thanks: 'Thank you. Questions?',
    action: 'Try it free',
    docs: 'docs.usesoba.xyz',
    film: 'Demo film · 2:57',
    doors: [
      { kind: 'telegram', name: '@soba1_bot', does: 'Open in Telegram', url: 'https://t.me/soba1_bot' },
      { kind: 'hub', name: 'Even Hub', does: 'Get the Beta', url: 'https://usesoba.xyz/get' },
    ],
    note: {
      time: '0:54–1:00',
      until: 60,
      say: 'And it doesn’t end here: Sōba is on Even Hub in Beta, in store review now. Thank you.',
    },
  },

  /** After the close, for questions. */
  safety: {
    pill: 'For questions · safety',
    lines: ['Safe by'],
    plate: 'construction.',
    rows: [
      [
        'Your keys can’t move money out',
        'Exchange keys that can withdraw are refused at connect. Hyperliquid trades through an agent wallet that cannot withdraw.',
      ],
      [
        'What you read is what is sent',
        'Every action’s terms are sealed into its read-back. A changed price means a new read-back, never a silent resend.',
      ],
      [
        'Checked before it goes',
        'One gate for every surface: allowed on this app, within your per-order limit, money in the right place.',
      ],
      ['Real and Demo never mix', 'One switch moves the lens, the website and Telegram together.'],
      [
        'Nothing unknown is called failed',
        'No answer in 10 seconds shows as Unknown and is checked until it settles.',
      ],
    ],
    note: {
      time: 'Q&A',
      until: 60,
      say: 'If they ask about safety: Sōba never holds money. Keys that can withdraw are refused, the wallet signs every send, and what you read back is exactly what is sent.',
    },
  },

  proof: {
    pill: 'For questions · proof',
    lines: ['Seven fills,'],
    plate: 'on the explorer.',
    sub: 'Hyperliquid Testnet · 27 November 2026, UTC · sent through Sōba’s own trade path',
    account: 'Account',
    note: {
      time: 'Q&A',
      until: 60,
      say: 'If they ask for proof: seven fills on Hyperliquid Testnet on 27 November, each with its transaction on the explorer, and the demo film shows one being said and sent.',
    },
  },

  tracks: {
    pill: 'For questions · the tracks’ own examples',
    lines: ['Their examples,'],
    plate: 'in Sōba.',
    rows: [
      [
        '“Check a wallet balance, live odds or an open position”',
        'Home and each app’s home on the lens, Polymarket odds as a YES meter, a position with its distance to liquidation.',
      ],
      [
        '“Place a testnet bet or order by voice and confirm with one tap”',
        '“Long BTC 10x with 50 dollars” on Hyperliquid Testnet becomes a read-back. Tap sends it.',
      ],
      [
        '“Follow PnL, positions and price alerts during a trading session”',
        'Home’s day P/L, Needs you, fills read as “Stop hit” or “Target hit”, price alerts and shortcuts.',
      ],
      [
        '“Move $500 from spot to margin? Yes / No”',
        'Spot to futures on Binance, Funding to trading on Bybit and OKX, each as a read-back.',
      ],
      [
        'Best Telegram integration',
        'Alerts, receipts and proposals, calls copied after a read-back and scored per caller, Ask by voice note.',
      ],
    ],
    note: {
      time: 'Q&A',
      until: 60,
      say: 'If they ask how it fits the tracks: every example on the track cards is in Sōba, on the lens.',
    },
  },
} as const

/** Bold runs inside a line of copy: plain strings, and `[text]` for the part in bold. */
export type Rich = readonly (string | readonly [string])[]
