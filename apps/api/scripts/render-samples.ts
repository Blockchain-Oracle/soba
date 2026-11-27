/**
 * Renders the bot's pictures with sample numbers, to look at them without
 * Telegram: `pnpm --filter @soba/api exec tsx scripts/render-samples.ts <out-dir>`.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bannerCard,
  dayCard,
  depositCard,
  homeCard,
  howToCard,
  openCard,
  resultCard,
  welcomeCard,
} from '../src/telegram/render/cards'
import { png } from '../src/telegram/render/draw'

const out = process.argv[2] ?? '.'
const day = Array.from({ length: 48 }, (_, i) => 14_600 + Math.sin(i / 6) * 120 + i * 9)
const data = {
  mode: 'test' as const,
  worthUsd: 14_996,
  todayUsd: 212.4,
  todayPct: 1.7,
  day,
  open: 3,
  callsWaiting: 2,
  glassesOn: true,
  apps: [
    { venue: 'binance' as const, valueUsd: 10_000 },
    { venue: 'hyperliquid' as const, valueUsd: 4_996 },
  ],
}
const cards = {
  home: homeCard(data),
  day: dayCard({ ...data, todayUsd: -84.2, todayPct: -0.6, day: [...day].reverse() }, 'Thu 27 Nov'),
  open: openCard(
    [
      {
        symbol: 'ETH',
        side: 'long',
        leverage: 25,
        venue: 'hyperliquid',
        valueUsd: 4688,
        pnlUsd: 51.2,
        pnlPct: 1.1,
      },
      {
        symbol: 'BTC',
        side: 'short',
        leverage: 5,
        venue: 'binance',
        valueUsd: 2100,
        pnlUsd: -36.8,
        pnlPct: -8.4,
      },
      {
        symbol: 'SOL',
        side: 'long',
        leverage: 3,
        venue: 'hyperliquid',
        valueUsd: 640,
        pnlUsd: 12.4,
        pnlPct: 5.8,
      },
    ],
    'test',
  ),
  banner: bannerCard(),
  welcome: welcomeCard('Blockchain Oracle', 'live'),
  howto: howToCard('live'),
  result: resultCard(
    {
      symbol: 'SOL',
      side: 'long',
      leverage: 3,
      pct: 12.4,
      entry: 182.55,
      exit: 190.1,
      held: '5 h 12 min',
      source: 'Crypto Inner Circle',
      venue: 'hyperliquid',
    },
    'test',
  ),
  deposit: depositCard(
    {
      venue: 'bybit',
      coin: 'USDT',
      network: 'Arbitrum',
      address: '0x4f6a2b9c3d1e7f80a5b6c7d8e9f0a1b2c3d4e5f6',
      note: 'Only USDT on Arbitrum. Anything else sent here may be lost.',
    },
    'live',
  ),
  empty: homeCard({
    ...data,
    mode: 'live',
    apps: [],
    worthUsd: null,
    todayUsd: null,
    todayPct: null,
    day: [],
    open: 0,
    callsWaiting: 0,
    glassesOn: false,
  }),
}
for (const [name, el] of Object.entries(cards)) {
  writeFileSync(join(out, `tg-${name}.png`), await png(el))
  console.log('wrote', name)
}
