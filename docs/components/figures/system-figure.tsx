'use client'

import { Globe, MessageSquareText, Radar, ShieldCheck } from 'lucide-react'
import { FigureFrame } from './frame'
import { Area, Arrows, Caps, Chip, Dot, Glasses, Ground, Leg, LensMark, Packet, Path, Well } from './kit'

/*
 * FIG · How Sōba works. The lit path is what reaches the wearer: the live engine reads the eight apps, turns
 * what matters into cards, sends them to the plugin on the phone, which draws them on the G2. A tap comes back
 * the same way and only reaches an app after the read-back and the checks. The website, Telegram and voice
 * are other doors into the same server.
 */

const LOOP = 9
const STEPS = [
  'The live engine reads your apps: prices, positions, orders, bets and balances',
  'It sends the plugin cards over a WebSocket, riskiest first',
  'The plugin lays each card out for the 576 × 288 lens and draws it on the G2',
  'A tap comes back the same way; after the read-back and the checks, the order goes to the app',
]
const LABEL =
  'How Sōba works: the server reads eight apps and sends cards over a WebSocket to the Sōba plugin in the Even App on your phone, which draws them on the G2 glasses over Bluetooth. A tap travels back, passes a read-back and checks on the server, and becomes an order on the app. The website and the Telegram bot connect to the same server; ElevenLabs turns speech into text and OpenAI reads the intent.'

const APPS: [string, string][] = [
  ['Hyperliquid', 'hyperliquid.png'],
  ['Polymarket', 'polymarket.png'],
  ['Gram Wallet', 'gram.png'],
  ['Trust Wallet', 'trust.svg'],
  ['Binance', 'binance.svg'],
  ['Bybit', 'bybit.jpg'],
  ['OKX', 'okx.png'],
  ['Coinbase', 'coinbase.svg'],
]

function Wide() {
  // In: app → engine → plugin → glasses. Out: glasses → plugin → checks → app.
  const a = 'M862 228H786'
  const b = 'M528 300C478 300 478 372 430 372'
  const c = 'M214 372H170'
  const d = 'M170 404H214'
  const e = 'M430 404C478 404 478 392 528 392'
  const f = 'M786 392C824 392 824 228 862 228'
  return (
    <svg viewBox="0 0 1200 740" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="sys-w" w={1200} h={740} caption="Fig · How Sōba works" />

      {/* You */}
      <Glasses c={{ x: 100, y: 388 }} w={132} />
      <Caps at={{ x: 95, y: 452 }} tone="ink">
        Even G2
      </Caps>
      <Caps at={{ x: 192, y: 356 }}>BT</Caps>

      <Area x={196} y={292} w={252} h={190} label="Your phone" dashed />
      <Chip
        at={{ x: 322, y: 388 }}
        w={212}
        h={64}
        label="Sōba plugin"
        sub="in the Even App"
        tone="lit"
        icon={(p) => <LensMark c={p} w={34} />}
      />
      <Caps at={{ x: 322, y: 462 }}>mic · tap · swipe</Caps>

      {/* Doors into the same server */}
      <Chip
        at={{ x: 322, y: 150 }}
        w={212}
        label="Website"
        sub="usesoba.xyz"
        icon={(p) => <Well c={p} icon={Globe} />}
      />
      <Chip at={{ x: 655, y: 150 }} w={236} label="Telegram bot" sub="@soba1_bot" logo="telegram.svg" />
      <Path d="M322 179C322 214 560 206 560 236" tone="muted" dashed arrow />
      <Path d="M655 179V236" tone="muted" dashed arrow />

      {/* Sōba's server */}
      <Area x={506} y={238} w={302} h={318} label="Sōba server" tint />
      <Chip
        at={{ x: 657, y: 300 }}
        w={258}
        h={60}
        label="Live engine"
        sub="reads every app"
        icon={(p) => <Well c={p} icon={Radar} tone="lit" />}
      />
      <Chip
        at={{ x: 657, y: 392 }}
        w={258}
        h={60}
        label="Read-back & checks"
        sub="before money moves"
        icon={(p) => <Well c={p} icon={ShieldCheck} />}
      />
      <Chip
        at={{ x: 657, y: 484 }}
        w={258}
        h={60}
        label="Answer engine"
        sub="voice · Ask Sōba"
        icon={(p) => <Well c={p} icon={MessageSquareText} />}
      />

      <Chip
        at={{ x: 470, y: 684 }}
        w={196}
        label="ElevenLabs"
        sub="speech to text"
        logo="elevenlabs.svg"
        tile
      />
      <Chip at={{ x: 672, y: 684 }} w={186} label="OpenAI" sub="reads intent" logo="openai.svg" tile />
      <Chip at={{ x: 868, y: 684 }} w={186} label="PostgreSQL" logo="postgresql.svg" tile />
      <Path d="M560 556C560 610 470 610 470 652" tone="muted" dashed arrow />
      <Path d="M657 556C657 610 672 610 672 652" tone="muted" dashed arrow />
      <Path d="M760 556C760 610 868 610 868 652" tone="muted" dashed />

      {/* Your apps */}
      <Area x={862} y={110} w={314} h={530} label="Your eight apps" />
      {APPS.map(([name, logo], i) => (
        <Chip key={name} at={{ x: 1019, y: 178 + i * 61 }} w={270} h={48} label={name} logo={logo} />
      ))}

      {/* The lit loop */}
      <Path d={a} tone="lit" width={3} arrow glow />
      <Path d={b} tone="lit" width={3} arrow glow />
      <Path d={c} tone="lit" width={3} arrow glow />
      <Path d={d} tone="ink" width={2} arrow />
      <Path d={e} tone="ink" width={2} arrow />
      <Path d={f} tone="ink" width={2} arrow />

      <Dot at={{ x: 822, y: 228 }} n={1} />
      <Dot at={{ x: 480, y: 336 }} n={2} />
      <Dot at={{ x: 192, y: 430 }} n={3} />
      <Dot at={{ x: 824, y: 330 }} n={4} />

      <Leg
        d={a}
        loop={LOOP}
        stops={[
          [0.02, 0],
          [0.14, 1],
        ]}
        show={[0.02, 0.15]}
      >
        <Packet label="BTC −3%" />
      </Leg>
      <Leg
        d={b}
        loop={LOOP}
        stops={[
          [0.17, 0],
          [0.32, 1],
        ]}
        show={[0.16, 0.33]}
      >
        <Packet label="card" />
      </Leg>
      <Leg
        d={c}
        loop={LOOP}
        stops={[
          [0.34, 0],
          [0.42, 1],
        ]}
        show={[0.34, 0.43]}
      >
        <Packet label="▶" w={30} />
      </Leg>
      <Leg
        d={d}
        loop={LOOP}
        stops={[
          [0.55, 0],
          [0.62, 1],
        ]}
        show={[0.55, 0.63]}
      >
        <Packet label="tap" tone="ink" />
      </Leg>
      <Leg
        d={e}
        loop={LOOP}
        stops={[
          [0.64, 0],
          [0.76, 1],
        ]}
        show={[0.64, 0.77]}
      >
        <Packet label="close 50%" tone="ink" />
      </Leg>
      <Leg
        d={f}
        loop={LOOP}
        stops={[
          [0.8, 0],
          [0.94, 1],
        ]}
        show={[0.8, 0.96]}
      >
        <Packet label="order" tone="ink" />
      </Leg>
    </svg>
  )
}

function Tall() {
  const k = 1.25
  const a = 'M157 752V586'
  const b = 'M157 516C157 452 252 446 252 388'
  const c = 'M270 316V200'
  const d = 'M292 388C292 446 383 452 383 516'
  const e = 'M383 586V752'
  return (
    <svg viewBox="0 0 540 1250" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="sys-t" w={540} h={1250} caption="Fig · How Sōba works" k={1.3} />

      <Glasses c={{ x: 270, y: 140 }} w={230} />
      <Caps at={{ x: 270, y: 224 }} k={k} tone="ink">
        Even G2
      </Caps>

      <Area x={40} y={262} w={460} h={150} label="Your phone" dashed k={k} />
      <Chip
        at={{ x: 270, y: 352 }}
        w={300}
        h={66}
        k={k}
        label="Sōba plugin"
        sub="in the Even App"
        tone="lit"
        icon={(p) => <LensMark c={p} w={34} />}
      />

      <Area x={40} y={452} w={460} h={190} label="Sōba server" tint k={k} />
      <Chip
        at={{ x: 157, y: 552 }}
        w={210}
        h={64}
        k={1.05}
        label="Live engine"
        icon={(p) => <Well c={p} icon={Radar} tone="lit" />}
      />
      <Chip
        at={{ x: 383, y: 552 }}
        w={210}
        h={64}
        k={1.05}
        label="Checks"
        icon={(p) => <Well c={p} icon={ShieldCheck} />}
      />

      <Area x={40} y={684} w={460} h={340} label="Your eight apps" k={k} />
      {APPS.map(([name, logo], i) => (
        <Chip
          key={name}
          at={{ x: i % 2 ? 383 : 157, y: 778 + Math.floor(i / 2) * 64 }}
          w={210}
          h={50}
          k={1.05}
          label={name}
          logo={logo}
        />
      ))}

      <Chip
        at={{ x: 157, y: 1100 }}
        w={210}
        k={1.05}
        label="Website"
        icon={(p) => <Well c={p} icon={Globe} />}
      />
      <Chip at={{ x: 383, y: 1100 }} w={210} k={1.05} label="Telegram" logo="telegram.svg" />
      <Chip at={{ x: 157, y: 1180 }} w={210} k={1.05} label="ElevenLabs" logo="elevenlabs.svg" tile />
      <Chip at={{ x: 383, y: 1180 }} w={210} k={1.05} label="OpenAI" logo="openai.svg" tile />

      <Path d={a} tone="lit" width={3} arrow glow />
      <Path d={b} tone="lit" width={3} arrow glow />
      <Path d={c} tone="lit" width={3} arrow glow />
      <Path d={d} tone="ink" width={2} arrow />
      <Path d={e} tone="ink" width={2} arrow />
      <Dot at={{ x: 157, y: 664 }} n={1} k={k} />
      <Dot at={{ x: 196, y: 446 }} n={2} k={k} />
      <Dot at={{ x: 270, y: 250 }} n={3} k={k} />
      <Dot at={{ x: 383, y: 664 }} n={4} k={k} />
      <Leg
        d={a}
        loop={LOOP}
        stops={[
          [0.02, 0],
          [0.16, 1],
        ]}
        show={[0.02, 0.17]}
      >
        <Packet label="BTC −3%" />
      </Leg>
      <Leg
        d={b}
        loop={LOOP}
        stops={[
          [0.18, 0],
          [0.32, 1],
        ]}
        show={[0.18, 0.33]}
      >
        <Packet label="card" />
      </Leg>
      <Leg
        d={c}
        loop={LOOP}
        stops={[
          [0.34, 0],
          [0.44, 1],
        ]}
        show={[0.34, 0.45]}
      >
        <Packet label="▶" w={30} />
      </Leg>
      <Leg
        d={d}
        loop={LOOP}
        stops={[
          [0.58, 0],
          [0.72, 1],
        ]}
        show={[0.58, 0.73]}
      >
        <Packet label="close 50%" tone="ink" />
      </Leg>
      <Leg
        d={e}
        loop={LOOP}
        stops={[
          [0.76, 0],
          [0.92, 1],
        ]}
        show={[0.76, 0.94]}
      >
        <Packet label="order" tone="ink" />
      </Leg>
    </svg>
  )
}

export function SystemFigure({ className }: { className?: string }) {
  return (
    <FigureFrame
      name="system"
      steps={STEPS}
      wide={<Wide />}
      tall={<Tall />}
      {...(className ? { className } : {})}
    />
  )
}
