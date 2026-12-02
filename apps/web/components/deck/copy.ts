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
 * - The Even Hub listing: Even's storefront lists Soba v0.1.3 by Blockchain Oracle as public
 *   (approved 2 December 2026); v0.1.4 is in Beta.
 */

export const DECK = {
  brand: 'Sōba',
  site: 'usesoba.xyz',
  bot: '@soba1_bot',
  botUrl: 'https://t.me/soba1_bot',
  keys: '← → move · L light/dark · F full screen',
  storeUrl: 'https://hub.evenrealities.com/catalogue/trade.soba.glasses',

  /** 1 · Who is speaking, and the name. */
  cover: {
    pill: 'Heads Up finalist · Even G2',
    lines: ['Abu.', 'Blockchain'],
    plate: 'Oracle.',
    sub: [
      'I built ',
      ['Sōba'],
      '. 相場, said “sōba”, is Japanese for ',
      ['the market price'],
      ', and for the market itself.',
    ],
    stamp: 'Real lens frame · Sōba Home',
  },

  /** 4 · The live demo. */
  act: {
    pill: 'Live demo · Hyperliquid Testnet',
    lines: ['It works.'],
    plate: 'Let me demo it.',
    sub: [
      'A trade by voice on ',
      ['Hyperliquid Testnet'],
      ': say it, the lens reads it back, a tap sends it. Then its receipt in Telegram.',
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

  /** 2 · The eight apps, working. */
  apps: {
    pill: 'Live on mainnet and testnet',
    lines: ['The eight apps you asked for.'],
    plate: 'Not a prototype.',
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

  /** 3 · On the store. */
  store: {
    pill: 'Approved · 2 December',
    lines: ['Live on'],
    plate: 'Even Hub.',
    sub: [
      'Even’s store review approved Sōba. ',
      ['Any G2 owner can install it from the Even Realities app, today.'],
    ],
    open: 'Open the store listing',
    listing: {
      name: 'Soba',
      by: 'Blockchain Oracle',
      tagline: 'Your trading apps at a glance. Act with a tap.',
      badge: 'Public',
      facts: [
        ['Version', '0.1.3'],
        ['Category', 'Productivity'],
        ['Package', 'trade.soba.glasses'],
      ],
      shots: [
        { src: '/store/apps.png', label: 'Every app, and which one needs you' },
        { src: '/store/liquidation.png', label: 'The alert comes with its action' },
        { src: '/store/review-close.png', label: 'Read back before anything is sent' },
        { src: '/store/position.png', label: 'A position, as a ring' },
      ],
    },
  },

  /** For questions · Telegram: what the bot sends when the glasses are off. */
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

  /** 5 · What is next. */
  next: {
    pill: 'Version one is out',
    lines: ['Sōba doesn’t'],
    plate: 'end here.',
    sub: [
      'The first version is on the store. It was built in six days, ',
      ['so the next work is making it solid, and shipping updates.'],
    ],
    steps: [
      {
        when: 'Now',
        title: 'Version one, public',
        text: 'On Even Hub for every G2 owner. Live on mainnet and testnet.',
      },
      {
        when: 'Next',
        title: 'Make it solid',
        text: 'Go back over what was built fast: the architecture, the speed, the rough edges.',
      },
      {
        when: 'Then',
        title: 'Keep shipping',
        text: 'Updates to the glasses, the website and the Telegram bot.',
      },
    ],
  },

  /** 7 · Questions, and every way in. */
  close: {
    pill: 'Thank you',
    lines: ['Thank you.'],
    plate: 'Any questions?',
    by: ['Abu', 'on-chain, Blockchain Oracle'],
    action: 'Try it free',
    docs: 'docs.usesoba.xyz',
    film: 'Demo film · 2:57',
    doors: [
      { kind: 'telegram', name: '@soba1_bot', does: 'Open in Telegram', url: 'https://t.me/soba1_bot' },
      {
        kind: 'hub',
        name: 'Even Hub',
        does: 'Install Sōba',
        url: 'https://hub.evenrealities.com/catalogue/trade.soba.glasses',
      },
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

  /** 6 · The transactions. */
  proof: {
    pill: 'Every trade has a transaction',
    lines: ['Check them'],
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
