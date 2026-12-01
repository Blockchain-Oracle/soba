import type { GlassView } from '@soba/core'

/**
 * The lens screens the deck shows, shaped exactly as the screen builders send
 * them, so the slides paint with the product's own renderer. The read-back and
 * its result carry the numbers of a real Hyperliquid Testnet fill (27 November
 * 2026, 19:02 UTC: half a BTC long closed, 0.00097 at 61,242).
 */

const live = { freshness: 'live' as const }

/** Home across every app: today's P/L beside the apps. */
export const HOME: GlassView = {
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
}

/** The alert that comes with its action: a short near liquidation. */
export const ALERT: GlassView = {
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
}

/** Said out loud: the words as they were heard, then what they will do. */
export const SAID: GlassView = {
  ...live,
  headerLeft: 'Ask · Demo',
  headerRight: 'heard',
  hint: 'Tap: review · Double-tap: cancel',
  body: [
    { text: '"close half my BTC"', tone: 'bright' },
    { text: 'Close 50% of BTC long', tone: 'bright' },
    { text: '0.00097 BTC · Hyperliquid', tone: 'normal' },
    { text: '', tone: 'dim' },
  ],
  layout: {
    kind: 'voice',
    said: 'close half my BTC',
    listening: false,
    lines: ['Close 50% of BTC long', '0.00097 BTC · Hyperliquid'],
  },
}

/** The read-back: size before and after, the price it fills near, the app. */
export const READ_BACK: GlassView = {
  ...live,
  headerLeft: 'Review · close BTC long',
  headerRight: 'not sent',
  hint: 'Tap: send · Double-tap: cancel',
  body: [
    { text: 'Close 50% of BTC long', tone: 'bright' },
    { text: '0.00097 BTC · ~$59.40 at market', tone: 'normal' },
    { text: 'Hyperliquid · Demo', tone: 'normal' },
  ],
  layout: {
    kind: 'review',
    sizes: { options: ['10%', '25%', '50%', '100%'], selected: 2 },
    change: { label: 'Size', before: '0.00195', after: '0.00098 BTC' },
    price: 'Near 61,242 · may move',
  },
}

/** Sent: the result, as the lens reports it. */
export const SENT: GlassView = {
  ...live,
  headerLeft: 'Result BTC · Demo',
  headerRight: 'Done',
  hint: 'Tap: activity · Double-tap: back',
  icon: 'check',
  body: [
    { text: 'Closed 0.00097 BTC long', tone: 'bright' },
    { text: 'at 61,242 · Hyperliquid', tone: 'normal' },
    { text: 'Saved in Activity', tone: 'normal' },
  ],
}
