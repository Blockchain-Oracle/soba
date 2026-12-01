import type { VenueId } from '@soba/core'

/**
 * The pitch's words: what each slide says, and what is said over it.
 *
 * Sources for every figure on screen:
 * - Slide 2: CEX.IO's survey of over 1,000 active crypto traders (68% check prices
 *   after going to bed almost every night or every night), and Will Wang, Even
 *   Realities' founder, at the G2 launch: "Technology shouldn't fight for your
 *   attention; it should free it."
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
  keys: '← → move · N notes · L light/dark · F full screen',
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
    by: ['Abu', 'on-chain, Blockchain Oracle'],
    note: {
      time: '0:00–0:07',
      until: 7,
      say: 'Hi everyone, I’m Abu. On-chain, people call me Blockchain Oracle. And I built Sōba.',
    },
  },

  why: {
    pill: 'Why I built it',
    lines: ['2 in 3 traders', 'check prices'],
    plate: 'in bed.',
    sub: [
      'In a survey of ',
      ['1,000+ active crypto traders'],
      ', 68% check prices after going to bed, most nights. The market never closes, so the phone never rests.',
    ],
    quote: '“Technology shouldn’t fight for your attention; it should free it.”',
    quoteBy: 'Will Wang, founder of Even Realities',
    moment: ['06:55', 'not up yet'],
    alerts: [
      { venue: 'hyperliquid', app: 'Hyperliquid', text: 'ETH is down 3.1% in 5 minutes' },
      { venue: 'bybit', app: 'Bybit', text: 'Price alert: ETHUSDT crossed 1,640' },
      { venue: 'binance', app: 'Binance', text: 'ETH −3.2% · tap to open the app' },
    ] satisfies readonly { venue: VenueId; app: string; text: string }[],
    caption: ['Your phone says a price moved. ', ['Not which position. Not how close.']],
    stamp: 'CEX.IO survey · 1,000+ traders',
    stampUrl: 'https://blog.cex.io/company-updates/crypto-traders-lose-sleep-35188',
    note: {
      time: '0:07–0:25',
      until: 25,
      say: 'I trade. And honestly, checking my positions is the main reason my phone comes out. It’s not just me: in a survey of a thousand traders, two out of three said they check prices after they’ve gone to bed. Even built these glasses so tech stops fighting for your attention. So I put my trading on them.',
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
      time: '0:25–0:33',
      until: 33,
      say: 'That’s Sōba. It takes the trading apps you already use, puts them on your G2, and shows you the one thing that needs you.',
    },
  },

  act: {
    pill: 'Live demo · Hyperliquid Testnet',
    lines: ['Say it.', 'Read back.'],
    plate: 'Then sent.',
    sub: [
      'Hold the temple and say what you want. The lens reads back the exact numbers. ',
      ['Tap sends. Double\u2011tap cancels.'],
    ],
    live: 'Live',
    doors: [
      { label: 'Open the live app', url: 'https://usesoba.xyz/app' },
      { label: '@soba1_bot', url: 'https://t.me/soba1_bot' },
    ],
    moment: ['08:16', 'one tap'],
    steps: ['Say it', 'Read back', 'Sent'],
    stamp: 'Real fill · Hyperliquid Testnet · 0x6f55a4…2c87',
    stampUrl:
      'https://app.hyperliquid-testnet.xyz/explorer/tx/0x6f55a4ba03f8529c70cf042f24353b010800bc9f9efb716e131e500cc2fc2c87',
    note: {
      time: '0:33–1:03',
      until: 63,
      say: 'And you can act on it. Let me show you, this is live right now. [Switch to the app] “Long BTC with twenty dollars.” It reads it back, I tap, sent, on Hyperliquid Testnet. And there’s the receipt in my Telegram. This bot has been messaging me all week; the server never stopped.',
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
          {
            venue: 'hyperliquid',
            does: 'Perps and spot: market, limit, stop, TWAP',
            real: 'Mainnet',
            demo: 'Testnet',
          },
          { venue: 'polymarket', does: 'Bets: buy, sell, claim, live odds', real: 'Mainnet', demo: null },
          { venue: 'gram', does: 'TON: send, swap, stake', real: 'Mainnet', demo: 'testnet' },
          { venue: 'trust', does: 'Five EVM networks: send, swap, earn', real: 'Mainnet', demo: 'testnets' },
        ],
      },
      {
        label: 'Track 03 · Exchanges & Stocks',
        apps: [
          { venue: 'binance', does: 'Futures and spot, stops, transfers', real: 'Real', demo: 'Demo' },
          { venue: 'bybit', does: 'Futures and spot, stops, transfers', real: 'Real', demo: 'Demo' },
          { venue: 'okx', does: 'Futures and spot, stops, transfers', real: 'Real', demo: 'Demo' },
          { venue: 'coinbase', does: 'Spot buy and sell, trade-only key', real: 'Real account', demo: null },
        ],
      },
    ] satisfies readonly {
      label: string
      apps: readonly { venue: VenueId; does: string; real: string; demo: string | null }[]
    }[],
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
      time: '1:03–1:15',
      until: 75,
      say: 'That was one app. Sōba covers eight: Hyperliquid, Polymarket, Gram and Trust Wallet, Binance, Bybit, OKX and Coinbase. Real accounts on mainnet, and demo. Plus a Telegram bot, and rules that watch for you.',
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
      time: '1:15–1:21',
      until: 81,
      say: 'It’s live right now. You can go use it at usesoba.xyz, and it never holds your money.',
    },
  },

  close: {
    pill: 'In Even Hub store review',
    lines: ['Sōba doesn’t'],
    plate: 'end here.',
    thanks: 'Thank you. Happy to take your questions.',
    hub: {
      title: 'Sōba on Even Hub',
      id: 'trade.soba.glasses',
      rows: [
        { state: 'Beta', text: 'v0.1.4 · G2 owners install it today', on: true },
        { state: 'Store review', text: 'Submitted 28 Nov · awaiting Even’s decision', on: false },
      ],
      badge: 'In review',
      url: 'https://usesoba.xyz/get',
    },
    action: 'Try it free',
    docs: 'docs.usesoba.xyz',
    film: 'Demo film · 2:57',
    doors: [
      { kind: 'telegram', name: '@soba1_bot', does: 'Open in Telegram', url: 'https://t.me/soba1_bot' },
      { kind: 'hub', name: 'Even Hub', does: 'Get the Beta', url: 'https://usesoba.xyz/get' },
    ],
    note: {
      time: '1:21–1:35',
      until: 95,
      say: 'I built this in six days for this hackathon, and I’m proud that it works. And it doesn’t end here: Sōba is on Even Hub in Beta, and the store listing is in review right now. Thank you. Happy to take any questions you might have.',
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
      until: 95,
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
      until: 95,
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
      until: 95,
      say: 'If they ask how it fits the tracks: every example on the track cards is in Sōba, on the lens.',
    },
  },
} as const

/** Bold runs inside a line of copy: plain strings, and `[text]` for the part in bold. */
export type Rich = readonly (string | readonly [string])[]
