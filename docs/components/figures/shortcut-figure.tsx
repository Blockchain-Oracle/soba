'use client'

import { ListPlus, Radar, Tag, Timer, Zap } from 'lucide-react'
import { FigureFrame } from './frame'
import { Area, Arrows, Caps, Chip, Dot, Ground, Leg, MiniLens, Note, Packet, Path, Well } from './kit'

/*
 * FIG · A shortcut fires. Built once (When · Do · Name), watched on the server with nothing open, and when it
 * fires it proposes the exact trade on the glasses, or in Telegram when they're off. Skip is selected first;
 * nothing runs without the wearer's yes.
 */

const LOOP = 9
const STEPS = [
  'Build it once on the website (When · Do · Name), from a template, or say it',
  'The server watches it with nothing open, checking prices every 20 s',
  'It fires as a proposal on the glasses with Skip selected first, or in Telegram when they’re off',
  'Review opens the read-back and only your tap sends; a proposal at market lasts 30 s, others 60 s',
]
const LABEL =
  'A shortcut fires: built on the website as When ETH short is within 10% of liquidation, Do close 25%, Name Protect ETH. Sōba’s server watches it with nothing open. When it fires, the glasses show a proposal, Skip this trade or Review this trade, with a countdown; when the glasses are off it goes to Telegram with Do it and Skip. Nothing runs without your yes.'

const PROPOSAL = [
  'ETH short 4.8% from liquidation',
  'Suggests: close 25% at market',
  '▶ Skip this trade',
  '▷ Review this trade',
]

function Wide() {
  const fire = 'M542 222V300'
  const lens = 'M666 330C720 330 712 222 744 222'
  const tg = 'M666 352C710 352 720 430 776 430'
  return (
    <svg viewBox="0 0 1200 560" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="sc-w" w={1200} h={560} caption="Fig · A shortcut fires" />

      <Area x={24} y={92} w={320} h={360} label="Website · Automate" />
      <Chip
        at={{ x: 184, y: 172 }}
        w={276}
        h={62}
        label="When"
        sub="ETH short within 10% of liq"
        icon={(p) => <Well c={p} icon={Zap} />}
      />
      <Chip
        at={{ x: 184, y: 266 }}
        w={276}
        h={62}
        label="Do"
        sub="close 25%"
        icon={(p) => <Well c={p} icon={ListPlus} />}
      />
      <Chip
        at={{ x: 184, y: 360 }}
        w={276}
        h={62}
        label="Name"
        sub="Protect ETH"
        icon={(p) => <Well c={p} icon={Tag} />}
      />
      <Path d="M184 204V234" arrow />
      <Path d="M184 298V328" arrow />
      <Path d="M322 266C356 266 360 192 410 192" tone="ink" width={2} arrow />

      <Area x={380} y={92} w={326} h={360} label="Sōba server" tint />
      <Chip
        at={{ x: 542, y: 192 }}
        w={276}
        h={62}
        label="Watcher"
        sub="every 20 s · nothing open"
        icon={(p) => <Well c={p} icon={Radar} tone="lit" />}
      />
      <Chip
        at={{ x: 542, y: 340 }}
        w={276}
        h={62}
        label="Proposal"
        sub="30 s at market · 60 s"
        tone="lit"
        icon={(p) => <Well c={p} icon={Timer} tone="lit" />}
      />
      <Note at={{ x: 542, y: 420 }} tone="muted" size={12.5}>
        skipped if muted or nowhere to ask
      </Note>

      <Caps at={{ x: 916, y: 104 }} tone="lit">
        Shortcut · Protect ETH · 18s left
      </Caps>
      <MiniLens
        at={{ x: 916, y: 222 }}
        w={340}
        lines={PROPOSAL}
        focus={2}
        hint="Tap: skip · Double-tap: back"
      />
      <Chip at={{ x: 916, y: 430 }} w={280} h={60} label="Telegram" sub="Do it · Skip" logo="telegram.svg" />
      <Note at={{ x: 916, y: 482 }} tone="muted" size={12.5}>
        when the glasses are off
      </Note>
      <Note at={{ x: 600, y: 530 }} tone="body" size={14}>
        Review → read-back → your tap sends · Skip → saved in Activity
      </Note>

      <Path d={fire} tone="lit" width={3} arrow glow />
      <Path d={lens} tone="lit" width={3} arrow glow />
      <Path d={tg} tone="muted" dashed arrow />

      <Dot at={{ x: 24, y: 92 }} n={1} />
      <Dot at={{ x: 542, y: 262 }} n={2} />
      <Dot at={{ x: 712, y: 282 }} n={3} />
      <Dot at={{ x: 318, y: 525 }} n={4} />

      <Leg
        d={fire}
        loop={LOOP}
        stops={[
          [0.1, 0],
          [0.3, 1],
        ]}
        show={[0.1, 0.31]}
      >
        <Packet label="fired" />
      </Leg>
      <Leg
        d={lens}
        loop={LOOP}
        stops={[
          [0.34, 0],
          [0.55, 1],
        ]}
        show={[0.34, 0.56]}
      >
        <Packet label="close 25%" />
      </Leg>
    </svg>
  )
}

function Tall() {
  const k = 1.2
  return (
    <svg viewBox="0 0 540 1140" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="sc-t" w={540} h={1140} caption="Fig · A shortcut fires" k={1.3} />
      <Area x={40} y={80} w={460} h={330} label="Website · Automate" k={k} />
      <Chip
        at={{ x: 270, y: 160 }}
        w={400}
        h={62}
        k={1.1}
        label="When"
        sub="ETH short within 10% of liq"
        icon={(p) => <Well c={p} icon={Zap} />}
      />
      <Chip
        at={{ x: 270, y: 250 }}
        w={400}
        h={62}
        k={1.1}
        label="Do"
        sub="close 25%"
        icon={(p) => <Well c={p} icon={ListPlus} />}
      />
      <Chip
        at={{ x: 270, y: 340 }}
        w={400}
        h={62}
        k={1.1}
        label="Name"
        sub="Protect ETH"
        icon={(p) => <Well c={p} icon={Tag} />}
      />
      <Path d="M270 410V460" tone="ink" arrow />
      <Area x={40} y={466} w={460} h={250} label="Sōba server" tint k={k} />
      <Chip
        at={{ x: 270, y: 550 }}
        w={400}
        h={62}
        k={1.1}
        label="Watcher"
        sub="every 20 s"
        icon={(p) => <Well c={p} icon={Radar} tone="lit" />}
      />
      <Chip
        at={{ x: 270, y: 648 }}
        w={400}
        h={62}
        k={1.1}
        label="Proposal"
        sub="30 s / 60 s"
        tone="lit"
        icon={(p) => <Well c={p} icon={Timer} tone="lit" />}
      />
      <Path d="M270 582V616" tone="lit" width={3} arrow glow />
      <Path d="M270 716V780" tone="lit" width={3} arrow glow />
      <MiniLens
        at={{ x: 270, y: 896 }}
        w={440}
        lines={PROPOSAL}
        focus={2}
        hint="Tap: skip · Double-tap: back"
      />
      <Chip
        at={{ x: 270, y: 1070 }}
        w={400}
        h={60}
        k={1.1}
        label="Telegram"
        sub="when the glasses are off"
        logo="telegram.svg"
      />
      <Dot at={{ x: 40, y: 80 }} n={1} k={k} />
      <Dot at={{ x: 40, y: 550 }} n={2} k={k} />
      <Dot at={{ x: 270, y: 748 }} n={3} k={k} />
    </svg>
  )
}

export function ShortcutFigure({ className }: { className?: string }) {
  return (
    <FigureFrame
      name="shortcut"
      steps={STEPS}
      wide={<Wide />}
      tall={<Tall />}
      {...(className ? { className } : {})}
    />
  )
}
