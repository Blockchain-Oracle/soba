import type { VenueId } from '@soba/core'

/**
 * The words on the pitch's slides. The talk itself is the speaker's own.
 *
 * Where each figure comes from:
 * - The fill on the demo slide, the seven Testnet fills, the test count and the size
 *   of the repository: the README's Proof and At a glance sections.
 * - The apps and what each does on mainnet, real accounts, testnet and demo:
 *   `packages/core/src/venues.ts` and the README's Built on table.
 * - The Telegram messages: the bot's own templates (`apps/api/src/telegram/notify.ts`
 *   and `shortcuts.ts`, and the stop-hit notice in `live/user-live.ts`).
 * - The Even Hub listing: v0.1.3 sent to store review on 28 November 2026, v0.1.4 in Beta.
 */

export const DECK = {
  brand: 'Sōba',
  site: 'usesoba.xyz',
  bot: '@soba1_bot',
  botUrl: 'https://t.me/soba1_bot',
  keys: '← → move · L light/dark · F full screen',

  /** 1 · Who is speaking, and what this is. */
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
  },

  /** 2 · What Sōba is. */
  see: {
    pill: 'What Sōba is',
    lines: ['What needs you'],
    mid: 'comes ',
    plate: 'first.',
    sub: [
      'Sōba takes ',
      ['the trading apps you already use'],
      ', puts them on your G2, and shows you ',
      ['the one thing that needs you.'],
    ],
    moment: ['08:15', 'hands full'],
    stamp: '4.8% from liquidation · Hyperliquid',
  },

  /** 3 · The live demo. */
  act: {
    pill: 'Live demo · Hyperliquid Testnet',
    lines: ['Say it.', 'Read back.'],
    plate: 'Then sent.',
    sub: [
      'Hold the temple and say what you want. The lens reads back the exact numbers. ',
      ['Tap sends. Double‑tap cancels.'],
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
  },

  /** 4 · Every app. */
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
  },

  /** 5 · It works: built in six days, and on mainnet. */
  works: {
    pill: 'Built for Heads Up',
    lines: ['Built in six days.'],
    plate: 'Live on mainnet.',
    cards: [
      {
        kind: 'real',
        title: 'Live on mainnet',
        where: 'Real accounts',
        url: 'https://usesoba.xyz/#apps',
        text: 'Hyperliquid, Polymarket and both wallets on mainnet. Binance, Bybit, OKX and Coinbase on your real account.',
      },
      {
        kind: 'demo',
        title: 'Demo, the same way',
        where: 'Testnet · Demo trading',
        url: 'https://docs.usesoba.xyz/docs/guide/real-and-demo',
        text: 'One switch moves the lens, the website and Telegram to test money. Every Demo screen says so.',
      },
      {
        kind: 'site',
        title: 'Try it free',
        where: 'usesoba.xyz/try',
        url: 'https://usesoba.xyz/try',
        text: 'One click gives you a funded Hyperliquid Testnet account and glasses in your browser. No sign‑up.',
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
      ['8', 'apps, real and demo', 'https://usesoba.xyz/#apps'],
      [
        '7',
        'Testnet fills on the explorer',
        'https://app.hyperliquid-testnet.xyz/explorer/address/0x18fb4f6679dcb927ef70b3b9be8b0440e7836b78',
      ],
      ['389', 'automated tests', 'https://github.com/Blockchain-Oracle/soba/actions'],
      ['94K', 'lines of TypeScript', 'https://github.com/Blockchain-Oracle/soba'],
    ],
  },

  /** 6 · Telegram: what the bot sends when the glasses are off. */
  telegram: {
    pill: 'Telegram · @soba1_bot',
    lines: ['Stops and', 'shortcuts,'],
    plate: 'in Telegram.',
    sub: [
      'With the glasses off, ',
      ['@soba1_bot'],
      ' tells you when a stop hits, when a shortcut fires and when a trade is done, ',
      ['each with its button.'],
    ],
    open: 'Open @soba1_bot',
    chat: {
      name: 'Soba',
      kind: 'bot',
      bar: 'Message',
      messages: [
        {
          id: 'receipt',
          mark: '🧾',
          title: 'Hyperliquid',
          lines: ['Closed 0.00097 BTC long at 61,242'],
          strong: null,
          small: null,
          at: '08:16',
          keys: [{ mark: null, label: 'Activity ↗' }],
        },
        {
          id: 'stop',
          mark: '🔔',
          title: 'Stop hit',
          lines: ['BTC long stop hit at $58,674', '0.002 BTC closed · P/L -$2.39'],
          strong: null,
          small: null,
          at: '11:42',
          keys: [
            { mark: '🔕', label: 'Pause 15 min' },
            { mark: null, label: 'Open Sōba ↗' },
          ],
        },
        {
          id: 'shortcut',
          mark: '⚡',
          title: 'Protect ETH',
          lines: ['ETH short hit +63% on margin'],
          strong: 'Close 25% · 1,746 ETH',
          small: 'Answer by 14:05. It’s checked again when you answer.',
          at: '14:03',
          keys: [
            { mark: '✅', label: 'Do it' },
            { mark: null, label: 'Skip' },
          ],
        },
      ],
    },
  },

  /** 7 · The close: the store listing, and every way in. */
  close: {
    pill: 'In Even Hub store review',
    lines: ['Sōba doesn’t'],
    plate: 'end here.',
    thanks: 'Thank you. Any questions?',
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
  },

  proof: {
    pill: 'For questions · proof',
    lines: ['Seven fills,'],
    plate: 'on the explorer.',
    sub: 'Hyperliquid Testnet · 27 November 2026, UTC · sent through Sōba’s own trade path',
    account: 'Account',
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
  },
} as const

/** Bold runs inside a line of copy: plain strings, and `[text]` for the part in bold. */
export type Rich = readonly (string | readonly [string])[]
