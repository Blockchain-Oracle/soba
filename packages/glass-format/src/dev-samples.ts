import type { CardChart, GlassView } from '@soba/core'

/**
 * DEVELOPMENT ONLY: never shown to a user or sent to the glasses in use.
 *
 * Lens 3.0's sheet (plan R7 S1): one view per template, shaped exactly as the
 * screen builders will send them. The numbers are examples for checking the
 * drawing; the product's screens carry live ones.
 */

const live = { freshness: 'live' as const }
const chart: CardChart = {
  span: '1h',
  caption: 'liq 19.8% away',
  unit: 'usd',
  closes: Array.from(
    { length: 60 },
    (_, i) => 91_400 + 420 * Math.sin(i / 7) + 160 * Math.sin(i / 2.3) - i * 6,
  ),
  levels: [
    { label: 'entry', price: 91_840 },
    { label: 'liq', price: 109_300 },
  ],
} as CardChart

export const SAMPLES: { name: string; view: GlassView }[] = [
  {
    name: 'Home · big number (d1)',
    view: {
      ...live,
      headerLeft: 'Real · $5.28M',
      headerRight: '1/5',
      hint: 'Tap: open · Double-tap: exit',
      body: [
        { text: '▶ Hyperliquid · $2.67M', tone: 'bright' },
        { text: '  Polymarket · $2.62M', tone: 'normal' },
        { text: '  Bybit · $41.2K', tone: 'normal' },
        { text: '  Binance · $18.9K', tone: 'normal' },
      ],
      layout: {
        kind: 'home',
        big: '+12.4K',
        caption: 'today · all apps',
        sub: '▲ 0.24% since 06:00',
        selected: 0,
        rows: [
          { text: 'Hyperliquid', value: '$2.67M', venue: 'hyperliquid', tone: 'normal' },
          { text: 'Polymarket', value: '$2.62M', venue: 'polymarket', tone: 'normal' },
          { text: 'Bybit', value: '$41.2K', venue: 'bybit', tone: 'normal' },
          { text: 'Binance', value: 'no stop', venue: 'binance', tone: 'bright' },
        ],
      },
    },
  },
  {
    name: 'Needs you · risk bars (d5)',
    view: {
      ...live,
      headerLeft: 'Needs you · Real',
      headerRight: '1/2',
      hint: 'Tap: open · Double-tap: home',
      body: [
        { text: '▶ ETH short 25x · 4.8% from liq', tone: 'bright' },
        { text: '  BTC short 40x · no stop', tone: 'bright' },
        { text: '  SOL long 5x · 31% from liq', tone: 'normal' },
        { text: '  HYPE long 3x · 46% from liq', tone: 'normal' },
      ],
      layout: {
        kind: 'bars',
        selected: 1,
        rows: [
          { text: 'ETH short 25x', value: '4.8%', fill: 0.92, tone: 'bright' },
          { text: 'BTC short 40x', value: '19%', tag: 'no stop', fill: 0.68, tone: 'bright' },
          { text: 'SOL long 5x', value: '31%', fill: 0.48, tone: 'normal' },
          { text: 'HYPE long 3x', value: '46%', fill: 0.22, tone: 'normal' },
        ],
      },
    },
  },
  {
    name: 'Polymarket · odds meters (d13)',
    view: {
      ...live,
      headerLeft: 'Polymarket · Real · $2.62M',
      headerRight: '1-3/12',
      hint: 'Tap: open · Double-tap: back',
      body: [
        { text: '▶ Fed cuts in December? · YES 98c', tone: 'bright' },
        { text: '  BTC above $100K by Dec 31? · YES 27c', tone: 'normal' },
        { text: '  ETH ETF inflow this week? · YES 71c', tone: 'normal' },
        { text: '', tone: 'dim' },
      ],
      layout: {
        kind: 'odds',
        selected: 0,
        rows: [
          { text: 'Fed cuts in December?', value: 'YES 98c', tag: '+6c', fill: 0.98, tone: 'normal' },
          { text: 'BTC above $100K by Dec 31?', value: 'YES 27c', tag: '-4c', fill: 0.27, tone: 'normal' },
          { text: 'ETH ETF inflow this week?', value: 'YES 71c', tag: '+2c', fill: 0.71, tone: 'normal' },
        ],
      },
    },
  },
  {
    name: 'Apps · status strip (d3)',
    view: {
      ...live,
      headerLeft: 'Your apps · Real',
      headerRight: '1/8',
      hint: 'Tap: open Hyperliquid · Double-tap: back',
      body: [
        { text: 'Hyperliquid · act', tone: 'bright' },
        { text: 'ETH short is 4.8% from liquidation', tone: 'normal' },
        { text: '', tone: 'dim' },
        { text: '', tone: 'dim' },
      ],
      layout: {
        kind: 'strip',
        selected: 0,
        apps: [
          { venue: 'hyperliquid', state: 'act' },
          { venue: 'polymarket', state: 'ok' },
          { venue: 'bybit', state: 'ok' },
          { venue: 'binance', state: 'watch' },
          { venue: 'okx', state: 'ok' },
          { venue: 'coinbase', state: 'read' },
          { venue: 'trust', state: 'ok' },
          { venue: 'gram', state: 'ok' },
        ],
        lines: ['Hyperliquid · $2.67M · act', 'ETH short is 4.8% from liquidation'],
      },
    },
  },
  {
    name: 'Alert · danger card (d6)',
    view: {
      ...live,
      headerLeft: 'Liquidation · Real',
      headerRight: 'now',
      hint: 'Tap: done · Double-tap: back',
      body: [
        { text: 'ETH short 25x · 4.8% from liquidation', tone: 'bright' },
        { text: 'Close half or add margin now', tone: 'normal' },
        { text: '▶ Done', tone: 'bright' },
        { text: '▷ View position', tone: 'normal' },
      ],
      layout: {
        kind: 'frame',
        style: 'danger',
        icon: 'warning',
        pills: ['LIQUIDATION', '~4 min'],
        title: 'ETH short 25x',
        lines: ['4.8% from liquidation · Hyperliquid', 'Close half or add margin now'],
        choices: ['Done', 'View position'],
        selected: 0,
      },
    },
  },
  {
    name: 'Shortcut · countdown (d8)',
    view: {
      ...live,
      headerLeft: 'Shortcut · Protect ETH',
      headerRight: '18s left',
      hint: 'Tap: skip · Double-tap: back',
      body: [
        { text: 'ETH short hit +63% on margin', tone: 'bright' },
        { text: 'Suggests: close 25% · ~$3.0M', tone: 'normal' },
        { text: '▶ Skip this trade', tone: 'bright' },
        { text: '▷ Review this trade', tone: 'normal' },
      ],
      layout: {
        kind: 'frame',
        style: 'countdown',
        pills: [],
        title: 'Protect ETH',
        lines: ['ETH short hit +63% on margin', 'Suggests: close 25% · ~$3.0M at market'],
        choices: ['Skip this trade', 'Review this trade'],
        selected: 0,
        left: 18,
        total: 30,
      },
    },
  },
  {
    name: 'Telegram call (d21)',
    view: {
      ...live,
      headerLeft: 'Call · @alpha_desk',
      headerRight: '2m ago',
      hint: 'Tap: skip · Double-tap: back',
      body: [
        { text: 'Long SOL 5x · entry 182-184', tone: 'bright' },
        { text: 'Your size: $2,000 · Bybit · Practice', tone: 'normal' },
        { text: '▶ Skip this call', tone: 'bright' },
        { text: '▷ Review copy', tone: 'normal' },
      ],
      layout: {
        kind: 'frame',
        style: 'call',
        pills: [],
        title: 'Long SOL 5x',
        lines: ['entry 182-184 · stop 176 · target 198', 'Your size: $2,000 · Bybit · Practice'],
        choices: ['Skip this call', 'Review copy'],
        selected: 0,
      },
    },
  },
  {
    name: 'Detail · liquidation ring (d7)',
    view: {
      ...live,
      headerLeft: 'ETH short 25x · Hyperliquid',
      headerRight: 'Real',
      hint: 'Tap: actions · Double-tap: home',
      body: [
        { text: 'ETH short 25x · 4.8% from liquidation', tone: 'bright' },
        { text: 'Mark 3,412.6 · Liq 3,576.0', tone: 'normal' },
        { text: 'Funding in 41:12', tone: 'dim' },
        { text: '', tone: 'dim' },
      ],
      layout: {
        kind: 'ring',
        pct: 4.8,
        scale: 30,
        caption: 'to liquidation',
        facts: [
          ['ETH short', '25x'],
          ['Mark', '3,412.6'],
          ['Liquidation', '3,576.0'],
          ['Funding in', '41:12'],
        ],
      },
    },
  },
  {
    name: 'Detail · chart and table (d11)',
    view: {
      ...live,
      headerLeft: 'BTC short 40x · Binance',
      headerRight: 'Real',
      hint: 'Tap: actions · Double-tap: home',
      body: [
        { text: 'BTC short 40x · +$24.1K', tone: 'bright' },
        { text: '19.8% from liquidation · no stop', tone: 'normal' },
        { text: 'Mark 91,230 · Size 4.2 BTC', tone: 'normal' },
        { text: '', tone: 'dim' },
      ],
      picture: chart,
      layout: {
        kind: 'detail',
        facts: [
          ['Mark', '91,230'],
          ['P/L', '+$24.1K'],
          ['Size', '4.2 BTC'],
          ['To liq', '+19.8%'],
        ],
      },
    },
  },
  {
    name: 'Read-back · sizes, before → after, faint price (d9, d10)',
    view: {
      ...live,
      headerLeft: 'Review · close ETH short',
      headerRight: 'not sent',
      hint: 'Tap: send · Double-tap: cancel',
      body: [
        { text: 'Close 50% of ETH short', tone: 'bright' },
        { text: '3,492.2069 ETH · ~$11.9M at market', tone: 'normal' },
        { text: 'Est. P/L +$1,015,237 before fees', tone: 'normal' },
      ],
      layout: {
        kind: 'review',
        sizes: { options: ['10%', '25%', '50%', '100%'], selected: 2 },
        change: { label: 'Size', before: '6,984', after: '3,492 ETH' },
        price: 'Near 3,412.6 · Hyperliquid market order',
      },
    },
  },
  {
    name: 'Set a stop · price ladder (d12)',
    view: {
      ...live,
      headerLeft: 'Review · set stop · BTC short',
      headerRight: 'not sent',
      hint: 'Tap: set stop · Double-tap: cancel',
      body: [
        { text: 'Set stop at 96,000 · BTC short 40x', tone: 'bright' },
        { text: 'Mark 91,230 · entry 91,840', tone: 'normal' },
        { text: 'Liquidation 109,300', tone: 'normal' },
        { text: 'Binance', tone: 'dim' },
      ],
      layout: {
        kind: 'ladder',
        levels: [
          { label: 'LIQ 109.3K', price: 109_300, tone: 'bright' },
          { label: 'STOP 96K', price: 96_000, tone: 'bright' },
          { label: 'ENTRY 91.8K', price: 91_840, tone: 'normal' },
          { label: 'TARGET 85.6K', price: 85_600, tone: 'normal' },
        ],
        mark: 91_230,
        facts: [
          ['Set stop', '96,000'],
          ['Mark', '91,230'],
          ['Stop to liq', '13.9%'],
          ['Risk if hit', '-$20.0K'],
        ],
      },
    },
  },
  {
    name: 'Wallet swap (d15w)',
    view: {
      ...live,
      headerLeft: 'Trust Wallet · Base',
      headerRight: 'not sent',
      hint: 'Tap: send to wallet · Double-tap: back',
      body: [
        { text: 'Swap 0.1 ETH → 341.20 USDC', tone: 'bright' },
        { text: 'rate 3,412 · network fee ~$0.04', tone: 'normal' },
        { text: 'Your wallet asks you to approve', tone: 'dim' },
        { text: '', tone: 'dim' },
      ],
      layout: {
        kind: 'swap',
        venue: 'trust',
        big: ['Swap 0.1 ETH', '-> 341.20 USDC'],
        lines: ['rate 3,412 · network fee ~$0.04', 'Your wallet asks you to approve'],
      },
    },
  },
  {
    name: 'Ask · streaming words (d14)',
    view: {
      ...live,
      headerLeft: 'Ask · Real',
      headerRight: 'heard',
      hint: 'Tap: review · Double-tap: cancel',
      body: [
        { text: '"buy fifty more on the Fed bet"', tone: 'bright' },
        { text: 'Buy 50 YES · Fed cuts in December', tone: 'bright' },
        { text: 'at 98c · $49.00 · Polymarket', tone: 'normal' },
        { text: '', tone: 'dim' },
      ],
      layout: {
        kind: 'voice',
        said: 'buy fifty more on the Fed bet',
        listening: false,
        lines: ['Buy 50 YES · Fed cuts in December', 'at 98c · $49.00 · Polymarket'],
      },
    },
  },
  {
    name: 'While away · big clock (d15, d20)',
    view: {
      ...live,
      headerLeft: 'While away · Real',
      headerRight: '',
      hint: 'Tap: open Activity · Double-tap: home',
      body: [
        { text: 'While you were away: 4 things', tone: 'bright' },
        { text: '08:13 Closed half ETH +$1.0M', tone: 'normal' },
        { text: '13:05 Fed +50 YES at 98c', tone: 'normal' },
        { text: '3 shortcuts armed · 2 alerts handled', tone: 'dim' },
      ],
      layout: {
        kind: 'away',
        clock: '22:10',
        date: 'Wed 27 Nov',
        notes: ['3 shortcuts armed', '2 alerts handled'],
        selected: 0,
        session: 'Session 2:41:07 · funding 41:12',
        items: [
          { time: '08:13', text: 'Closed half ETH +$1.0M' },
          { time: '13:05', text: 'Fed +50 YES at 98c' },
          { time: '18:40', text: 'Swap 0.1 ETH -> USDC' },
          { time: '21:02', text: 'BTC alert, skipped' },
        ],
      },
    },
  },
  {
    name: 'Today · day arc (d4)',
    view: {
      ...live,
      headerLeft: 'Today · +$12,410',
      headerRight: '2:41:07',
      hint: 'Tap: trades · Double-tap: back',
      body: [
        { text: 'Today +$12,410 since 06:00', tone: 'bright' },
        { text: '3 trades from the glasses', tone: 'normal' },
        { text: 'Best: closed half ETH +$1.0M', tone: 'normal' },
        { text: '', tone: 'dim' },
      ],
      layout: {
        kind: 'arc',
        points: Array.from({ length: 48 }, (_, i) => {
          const x = i / 47
          return 1200 + 9000 * x + 2200 * Math.sin(x * 9) + 900 * Math.sin(x * 23)
        }),
        marks: [
          { at: 0.24, label: 'ETH 1/2' },
          { at: 0.56, label: 'Fed +50' },
          { at: 0.8, label: 'swap' },
        ],
        ticks: ['06:00', '12:00', '18:40'],
      },
    },
  },
  {
    name: 'Shortcuts · checklist (d22)',
    view: {
      ...live,
      headerLeft: 'Shortcuts · 1 on',
      headerRight: '',
      hint: 'Double-tap: back',
      body: [
        { text: '▶ Near liquidation · on', tone: 'bright' },
        { text: '  Odds swing · off', tone: 'dim' },
      ],
      layout: {
        kind: 'checklist',
        selected: 0,
        rows: [
          {
            name: 'Near liquidation',
            rule: 'When any position liq under 10%, without a stop → propose close 25%',
            state: 'on',
            on: true,
          },
          { name: 'Odds swing', rule: 'When any bet moves 10¢ → notify me', state: 'off', on: false },
        ],
      },
    },
  },
  {
    name: 'Link · code box (d16)',
    view: {
      ...live,
      headerLeft: 'Sōba',
      headerRight: '',
      hint: 'Tap: try · Double-tap: exit',
      body: [
        { text: 'Link · usesoba.xyz/link · QXT7 NA9S', tone: 'bright' },
        { text: 'Try · tap · practice, no sign-up', tone: 'normal' },
        { text: 'A new code every 10 min', tone: 'dim' },
      ],
      layout: {
        kind: 'code',
        code: 'QXT7 NA9S',
        url: 'usesoba.xyz/link',
        note: 'Try · tap · practice, no sign-up',
        foot: 'A new code every 10 min',
      },
    },
  },
  {
    name: 'Accounts · bracket panels (d17)',
    view: {
      ...live,
      headerLeft: 'Bybit · Practice',
      headerRight: '',
      hint: 'Tap: add money · Double-tap: back',
      body: [
        { text: 'Total $41.2K · Free $12.0K', tone: 'bright' },
        { text: 'Ready to trade $12.0K', tone: 'normal' },
        { text: '1 position · SOL long 5x', tone: 'normal' },
        { text: '', tone: 'dim' },
      ],
      layout: {
        kind: 'panels',
        panels: [
          {
            title: 'Money',
            rows: [
              ['Total', '$41.2K'],
              ['Free', '$12.0K'],
            ],
          },
          {
            title: 'Risk',
            rows: [
              ['SOL L5x', '31%'],
              ['Margin', '$8.1K'],
            ],
          },
          {
            title: 'Ready',
            rows: [
              ['to trade', '$12.0K'],
              ['on', 'futures'],
            ],
          },
        ],
      },
    },
  },
  {
    name: 'How to use · legend box (d18)',
    view: {
      ...live,
      headerLeft: 'How to use',
      headerRight: '1/3',
      hint: 'Swipe: pages · Double-tap: back',
      body: [
        { text: 'Swipe up/down: move', tone: 'normal' },
        { text: 'Tap: open or review', tone: 'normal' },
        { text: 'Double-tap: back; on Home: exit', tone: 'normal' },
        { text: 'Hold: speak; release: finish', tone: 'normal' },
      ],
      layout: {
        kind: 'legend',
        lines: ['Every screen ends with what Tap does'],
        rows: [
          { gesture: 'Swipe up/down', mark: '▲▼', action: 'move' },
          { gesture: 'Tap', mark: '▶', action: 'open or review' },
          { gesture: 'Double-tap', mark: '×', action: 'back; on Home: exit' },
          { gesture: 'Hold', mark: '●', action: 'speak; release: finish' },
        ],
      },
    },
  },
  {
    name: 'Watchlist · pulse line (d19)',
    view: {
      ...live,
      headerLeft: 'Watchlist',
      headerRight: '',
      hint: 'Tap: open BTC · Double-tap: back',
      body: [
        { text: '▶ BTC · 91,230 · +0.4%', tone: 'bright' },
        { text: '  ETH · 3,412 · -1.2%', tone: 'normal' },
        { text: '  HYPE · 38.21 · +4.1%', tone: 'normal' },
        { text: '  SOL · 182.4 · +0.8%', tone: 'normal' },
      ],
      layout: {
        kind: 'pulse',
        ticker: 'HYPE 38.21 ▲4.1%   SOL 182.4 ▲0.8%',
        selected: 0,
        rows: [
          { text: 'BTC', value: '91,230', tag: '+0.4%', tone: 'normal' },
          { text: 'ETH', value: '3,412', tag: '-1.2%', tone: 'normal' },
          { text: 'HYPE', value: '38.21', tag: '+4.1%', tone: 'normal' },
          { text: 'SOL', value: '182.4', tag: '+0.8%', tone: 'normal' },
        ],
      },
    },
  },
]
