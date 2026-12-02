import type { VenueId } from '@soba/core'
import { EXCHANGE_GUIDES } from '@/lib/exchange-guides'

/**
 * The words on the pitch's slides. The talk itself is the speaker's own.
 *
 * Where each figure comes from:
 * - The fill on the demo slide, the seven Testnet fills, the test count and the size
 *   of the repository: the README's Proof and At a glance sections.
 * - The apps and what each does on mainnet, real accounts, testnet and demo:
 *   `packages/core/src/venues.ts` and the README's Built on table.
 * - The Telegram messages: the bot's own templates (`apps/api/src/telegram/notify.ts`,
 *   `panels.ts` and `shortcuts.ts`); the amounts are examples.
 * - The Even Hub listing: hub.evenrealities.com/catalogue/trade.soba.glasses, public and
 *   served signed out (Even's storefront API answers without an account), Soba v0.1.3 by
 *   Blockchain Oracle, updated 2 December 2026. Even's own QR code opens the Even Realities
 *   app (evenapp://), so the deck's code opens the web listing, which any phone can show.
 */

export const DECK = {
  brand: 'Sōba',
  site: 'usesoba.xyz',
  bot: '@soba1_bot',
  botUrl: 'https://t.me/soba1_bot',
  keys: '← → move · L light/dark · F full screen',
  storeUrl: 'https://hub.evenrealities.com/catalogue/trade.soba.glasses',

  /** 1 · Who is speaking, and what Sōba means. */
  cover: {
    pill: 'Heads Up finalist · Even G2',
    lines: ['I’m Abu,'],
    plate: 'Blockchain Oracle.',
    sub: ['And I built ', ['Sōba'], '.'],
    /** 相場: 相 read sō, 場 read ba. */
    word: {
      chars: [
        ['相', 'sō'],
        ['場', 'ba'],
      ],
      label: 'Sōba · Japanese',
      means: 'the market.',
      also: 'Also the market price.',
    },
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
    /** Where a viewer makes their own demo key: the same pages Sōba's connect guide opens. */
    keys: {
      label: 'Get your own API key',
      links: [
        { venue: 'binance', name: 'Binance Demo', url: EXCHANGE_GUIDES.binance.demo?.open.url ?? '' },
        { venue: 'bybit', name: 'Bybit Demo', url: EXCHANGE_GUIDES.bybit.demo?.open.url ?? '' },
      ],
      hint: 'On Bybit, switch to Demo Trading first.',
    },
    moment: ['08:16', 'one tap'],
    steps: ['Say it', 'Read back', 'Sent'],
    stamp: 'Real fill · Hyperliquid Testnet · 0x6f55a4…2c87',
    stampUrl:
      'https://app.hyperliquid-testnet.xyz/explorer/tx/0x6f55a4ba03f8529c70cf042f24353b010800bc9f9efb716e131e500cc2fc2c87',
  },

  /** 2 · The eight apps, working: each one's own mark, and where it runs. */
  apps: {
    pill: 'Live on mainnet and testnet',
    lines: ['The eight apps you asked for.'],
    plate: 'Not a prototype.',
    groups: [
      {
        label: 'Track 02 · Crypto & DeFi',
        apps: [
          { venue: 'hyperliquid', worlds: ['Mainnet', 'Testnet'] },
          { venue: 'polymarket', worlds: ['Mainnet'] },
          { venue: 'gram', worlds: ['Mainnet', 'Testnet'] },
          { venue: 'trust', worlds: ['Mainnet', 'Testnets'] },
        ],
      },
      {
        label: 'Track 03 · Exchanges & Stocks',
        apps: [
          { venue: 'binance', worlds: ['Real', 'Demo'] },
          { venue: 'bybit', worlds: ['Real', 'Demo'] },
          { venue: 'okx', worlds: ['Real', 'Demo'] },
          { venue: 'coinbase', worlds: ['Real account'] },
        ],
      },
    ] satisfies readonly {
      label: string
      apps: readonly { venue: VenueId; worlds: readonly string[] }[]
    }[],
    telegram: {
      label: 'And Telegram',
      name: '@soba1_bot',
      url: 'https://t.me/soba1_bot',
      does: 'Alerts, receipts and trades when the glasses are off.',
    },
  },

  /** 3 · On the store: the public listing itself, and a code that opens it. */
  store: {
    pill: 'Approved · 2 December',
    lines: ['Live on'],
    plate: 'Even Hub.',
    sub: ['Even’s store review approved Sōba. ', ['Any G2 owner can install it today.']],
    scan: 'Scan to open the listing',
    open: 'Open the store listing',
    url: 'hub.evenrealities.com/catalogue/trade.soba.glasses',
    /** Captured signed out on 2 December 2026: what anyone sees at the link. */
    shot: {
      src: '/deck/even-hub-listing.webp',
      alt: 'Sōba’s public page on Even Hub: Soba, by Blockchain Oracle. Your trading apps at a glance. Act with a tap.',
    },
    badge: 'Public',
    stamp: 'Signed out · what anyone sees',
  },

  /**
   * 5 · Telegram, after the demo: the demo's own fill, what's open, a shortcut asking first.
   * The bot's own wording: the receipt (`notify.ts`), Open now (`panels.ts`, the /open
   * command) and a shortcut's question (`shortcuts.ts`).
   */
  telegram: {
    pill: 'Telegram · @soba1_bot',
    lines: ['Your trades,'],
    plate: 'in Telegram.',
    sub: [
      'With the glasses off, ',
      ['@soba1_bot'],
      ' shows what’s open, sends every fill, and asks before a shortcut acts. ',
      ['Each with its button.'],
    ],
    open: 'Open @soba1_bot',
    chat: {
      name: 'Soba',
      kind: 'bot',
      bar: 'Message',
      messages: [
        {
          id: 'receipt',
          me: false,
          mark: '🧾',
          title: 'Hyperliquid',
          after: null,
          lines: ['Closed 0.00097 BTC long at 61,242'],
          strong: null,
          small: null,
          at: '08:16',
          keys: [{ mark: null, label: 'Activity ↗' }],
        },
        {
          id: 'ask',
          me: true,
          mark: null,
          title: '/open',
          after: null,
          lines: [],
          strong: null,
          small: null,
          at: '08:17',
          keys: [],
        },
        {
          id: 'open',
          me: false,
          mark: null,
          title: 'Open now',
          after: ' · Demo',
          lines: ['BTC long 10x · Hyperliquid · +$0.42 (+7.0%)', 'ETH short 5x · Bybit · −$0.31 (−2.6%)'],
          strong: null,
          small: null,
          at: '08:17',
          keys: [
            { mark: '🔄', label: 'Refresh' },
            { mark: null, label: 'Open in Sōba ↗' },
          ],
        },
        {
          id: 'shortcut',
          me: false,
          mark: '⚡',
          title: 'Protect ETH',
          after: null,
          lines: ['ETH short hit +63% on margin'],
          strong: 'Close 25% · 0.0089 ETH',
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

  /** 6 · What is next. */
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

  /** 8 · Questions, and every way in. */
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

  /** 7 · The transactions. */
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
