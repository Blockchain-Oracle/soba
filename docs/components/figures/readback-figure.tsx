'use client'

import { Gauge, ListChecks, Lock, Wallet } from 'lucide-react'
import { FigureFrame } from './frame'
import { Area, Arrows, Caps, Chip, Dot, Ground, Leg, MiniLens, Note, Packet, Path, Well } from './kit'

/*
 * FIG · A tap that moves money. The lens shows the exact terms with "Not sent"; the tap sends those frozen
 * terms; the server checks the seal, the free money and the per-order cap, writes the Activity row, and only
 * then places the order; the result comes back to the lens, and a missing answer reads Unknown, never failed.
 */

const LOOP = 10
const STEPS = [
  'The read-back shows the exact terms and "Not sent"; swiping changes only the preset size',
  'Tap sends those frozen terms; Double-tap cancels and nothing goes out',
  'The server runs only the plan it sealed, checks free money and the per-order cap, and writes Activity first',
  'The order goes to the app; the result comes back to the lens, and no answer reads Unknown, never failed',
]
const LABEL =
  'A tap that moves money: the lens shows a read-back, Close 50% of ETH short, Not sent. A tap sends the frozen terms to Sōba’s server, which checks the sealed terms, the free money and the per-order cap and writes the Activity row before sending the order to Hyperliquid. The result, Done, comes back to the lens. The server waits 10 seconds for the app; with no answer the send reads Unknown (on the lens after 15 seconds) and is checked every 4 seconds for up to 2 minutes.'

const REVIEW = ['Close 50% of ETH short', '3,492 ETH · ~$11.9M at market', 'Est. P/L +$1.0M before fees']
const RESULT = ['Closed 50% of ETH short', '3,492 ETH at 3,412.6', 'Saved in Activity']

const CHECKS = [
  { label: 'Sealed terms', sub: 'only the plan it showed', icon: Lock },
  { label: 'Free money', sub: 'checked before the send', icon: Wallet },
  { label: 'Most per order', sub: '$1,000 · closes never capped', icon: Gauge },
  { label: 'Activity first', sub: 'written before it goes out', icon: ListChecks },
]

function Wide() {
  const tap = 'M372 214C420 214 428 166 466 166'
  const out = 'M778 424C842 424 836 214 890 214'
  const back = 'M1016 244V336'
  return (
    <svg viewBox="0 0 1200 620" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="rb-w" w={1200} h={620} caption="Fig · A tap that moves money" />

      <Caps at={{ x: 210, y: 104 }} tone="lit">
        Review · not sent
      </Caps>
      <MiniLens at={{ x: 210, y: 214 }} w={320} lines={REVIEW} hint="Tap: send · Double-tap: cancel" />
      <Path d="M210 300V350" tone="muted" dashed arrow />
      <Note at={{ x: 210, y: 378 }} tone="muted" size={13}>
        Double-tap: cancel · nothing sent
      </Note>
      <Note at={{ x: 210, y: 404 }} tone="muted" size={13}>
        Swipe: 10% · 25% · 50% · 100%
      </Note>

      <Area x={442} y={92} w={360} h={440} label="Sōba server" tint />
      {CHECKS.map((c, i) => (
        <g key={c.label}>
          <Chip
            at={{ x: 622, y: 166 + i * 86 }}
            w={300}
            h={60}
            label={c.label}
            sub={c.sub}
            icon={(p) => <Well c={p} icon={c.icon} tone={i === 0 ? 'lit' : 'ink'} />}
          />
          {i < CHECKS.length - 1 ? (
            <Path d={`M622 ${197 + i * 86}V${222 + i * 86}`} tone="ink" arrow />
          ) : null}
        </g>
      ))}

      <Caps at={{ x: 1016, y: 152 }}>The app</Caps>
      <Chip at={{ x: 1016, y: 214 }} w={236} label="Hyperliquid" sub="market order" logo="hyperliquid.png" />
      <MiniLens at={{ x: 1016, y: 420 }} w={300} lines={RESULT} hint="Tap: activity · Double-tap: back" />
      <Caps at={{ x: 1016, y: 316 }} tone="lit">
        Result · done
      </Caps>
      <Note at={{ x: 1016, y: 540 }} tone="muted" size={13}>
        No answer in 10 s: Unknown, never failed
      </Note>
      <Note at={{ x: 1016, y: 562 }} tone="muted" size={13}>
        re-checked every 4 s, up to 2 min
      </Note>

      <Path d={tap} tone="lit" width={3} arrow glow />
      <Path d={out} tone="lit" width={3} arrow glow />
      <Path d={back} tone="ink" width={2} arrow />

      <Dot at={{ x: 48, y: 214 }} n={1} />
      <Dot at={{ x: 420, y: 190 }} n={2} />
      <Dot at={{ x: 466, y: 92 }} n={3} />
      <Dot at={{ x: 838, y: 318 }} n={4} />

      <Leg
        d={tap}
        loop={LOOP}
        stops={[
          [0.1, 0],
          [0.24, 1],
        ]}
        show={[0.1, 0.25]}
      >
        <Packet label="tap ▶" />
      </Leg>
      <Leg
        d="M622 166V424"
        loop={LOOP}
        stops={[
          [0.27, 0],
          [0.55, 1],
        ]}
        show={[0.27, 0.56]}
      >
        <Packet label="terms" />
      </Leg>
      <Leg
        d={out}
        loop={LOOP}
        stops={[
          [0.58, 0],
          [0.72, 1],
        ]}
        show={[0.58, 0.73]}
      >
        <Packet label="order" />
      </Leg>
      <Leg
        d={back}
        loop={LOOP}
        stops={[
          [0.76, 0],
          [0.86, 1],
        ]}
        show={[0.76, 0.97]}
      >
        <Packet label="filled" tone="ink" />
      </Leg>
    </svg>
  )
}

function Tall() {
  const k = 1.25
  return (
    <svg viewBox="0 0 540 1240" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="rb-t" w={540} h={1240} caption="Fig · A tap that moves money" k={1.3} />
      <Caps at={{ x: 270, y: 96 }} tone="lit" k={k}>
        Review · not sent
      </Caps>
      <MiniLens at={{ x: 270, y: 210 }} w={440} lines={REVIEW} hint="Tap: send · Double-tap: cancel" />
      <Path d="M270 330V388" tone="lit" width={3} arrow glow />
      <Dot at={{ x: 270, y: 356 }} n={2} k={k} />
      <Area x={40} y={396} w={460} h={430} label="Sōba server" tint k={k} />
      {CHECKS.map((c, i) => (
        <g key={c.label}>
          <Chip
            at={{ x: 270, y: 480 + i * 90 }}
            w={400}
            h={64}
            k={1.15}
            label={c.label}
            sub={c.sub}
            icon={(p) => <Well c={p} icon={c.icon} tone={i === 0 ? 'lit' : 'ink'} />}
          />
          {i < CHECKS.length - 1 ? (
            <Path d={`M270 ${513 + i * 90}V${537 + i * 90}`} tone="ink" arrow />
          ) : null}
        </g>
      ))}
      <Path d="M270 826V880" tone="lit" width={3} arrow glow />
      <Dot at={{ x: 270, y: 852 }} n={4} k={k} />
      <Chip
        at={{ x: 270, y: 914 }}
        w={300}
        h={60}
        k={1.15}
        label="Hyperliquid"
        sub="market order"
        logo="hyperliquid.png"
      />
      <Path d="M270 946V1000" tone="ink" width={2} arrow />
      <MiniLens at={{ x: 270, y: 1100 }} w={400} lines={RESULT} hint="Tap: activity · Double-tap: back" />
      <Dot at={{ x: 44, y: 210 }} n={1} k={k} />
      <Dot at={{ x: 66, y: 396 }} n={3} k={k} />
    </svg>
  )
}

export function ReadbackFigure({ className }: { className?: string }) {
  return (
    <FigureFrame
      name="readback"
      steps={STEPS}
      wide={<Wide />}
      tall={<Tall />}
      {...(className ? { className } : {})}
    />
  )
}
