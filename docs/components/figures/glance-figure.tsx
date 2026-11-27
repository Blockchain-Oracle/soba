'use client'

import { Bluetooth, Compass, LayoutTemplate, MonitorSmartphone, Ruler, Server } from 'lucide-react'
import { FigureFrame } from './frame'
import { Area, Arrows, Caps, Chip, Dot, Glasses, Ground, Leg, Note, Packet, Path, Well } from './kit'

/*
 * FIG · From a card to the lens. The server sends cards; on the phone the Navigator keeps the wearer's place
 * and runs the read-back locally; frameOf lays a card out as a Lens 3.0 template (or the classic text frame)
 * measured with the firmware's own font widths; the renderer sends only what changed through the Even Hub
 * bridge, and every drawn view is mirrored to the website.
 */

const LOOP = 8
const STEPS = [
  'The server sends cards (the deck) and interrupts; keys and decisions stay on the server',
  'On the phone, the Navigator keeps your place, the pointer and the read-back, with no round trip',
  'frameOf lays the screen out for 576 × 288, measured with the firmware’s own font widths',
  'The renderer sends only what changed: ≤ 8 text boxes and ≤ 4 images per page, over Bluetooth',
]
const LABEL =
  'From a card to the lens: Sōba’s server sends cards over the WebSocket; on the phone the Navigator picks the screen and handles gestures and the read-back; frameOf lays it out as a Lens 3.0 template with up to 8 text boxes and 4 images, measured with Even’s font metrics; the renderer updates the page through the Even Hub bridge and Bluetooth to the G2. Each drawn view is mirrored to the website and the phone page.'

function Wide() {
  const a = 'M226 220H286'
  const b = 'M496 220H546'
  const c = 'M756 220H806'
  const d = 'M1016 220H1062'
  return (
    <svg viewBox="0 0 1200 520" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="gl-w" w={1200} h={520} caption="Fig · From a card to the lens" />

      <Chip
        at={{ x: 126, y: 220 }}
        w={200}
        h={64}
        label="Cards"
        sub="deck · interrupt"
        icon={(p) => <Well c={p} icon={Server} />}
      />
      <Caps at={{ x: 126, y: 160 }}>Sōba server</Caps>

      <Area x={270} y={110} w={762} h={230} label="Sōba plugin · on your phone" dashed tone="lit" />
      <Chip
        at={{ x: 392, y: 220 }}
        w={206}
        h={64}
        label="Navigator"
        sub="place · read-back"
        icon={(p) => <Well c={p} icon={Compass} tone="lit" />}
      />
      <Chip
        at={{ x: 652, y: 220 }}
        w={206}
        h={64}
        label="frameOf"
        sub="Lens 3.0 template"
        icon={(p) => <Well c={p} icon={LayoutTemplate} tone="lit" />}
      />
      <Chip
        at={{ x: 912, y: 220 }}
        w={206}
        h={64}
        label="Renderer"
        sub="only what changed"
        icon={(p) => <Well c={p} icon={Ruler} tone="lit" />}
      />
      <Note at={{ x: 392, y: 290 }} tone="muted" size={12.5}>
        swipe · tap · back, local
      </Note>
      <Note at={{ x: 652, y: 290 }} tone="muted" size={12.5}>
        firmware font widths
      </Note>
      <Note at={{ x: 912, y: 290 }} tone="muted" size={12.5}>
        ≤ 8 text · ≤ 4 images
      </Note>

      <Glasses c={{ x: 1124, y: 220 }} w={108} />
      <Caps at={{ x: 1124, y: 270 }} tone="ink">
        576 × 288
      </Caps>
      <Caps at={{ x: 1046, y: 252 }}>BT</Caps>

      <Path d={a} tone="lit" width={3} arrow glow />
      <Path d={b} tone="lit" width={3} arrow glow />
      <Path d={c} tone="lit" width={3} arrow glow />
      <Path d={d} tone="lit" width={3} arrow glow />

      <Chip
        at={{ x: 392, y: 440 }}
        w={300}
        h={58}
        label="Website mirror · phone page"
        sub="each drawn view, as is"
        icon={(p) => <Well c={p} icon={MonitorSmartphone} />}
      />
      <Path d="M392 252V410" tone="muted" dashed arrow />
      <Chip
        at={{ x: 830, y: 440 }}
        w={340}
        h={58}
        label="Even Hub bridge"
        sub="rebuild ~165 ms · text ~83 ms · image ~800 ms"
        icon={(p) => <Well c={p} icon={Bluetooth} />}
      />
      <Path d="M912 252C912 340 830 350 830 410" tone="muted" dashed arrow />

      <Dot at={{ x: 126, y: 120 }} n={1} />
      <Dot at={{ x: 392, y: 150 }} n={2} />
      <Dot at={{ x: 652, y: 150 }} n={3} />
      <Dot at={{ x: 912, y: 150 }} n={4} />

      <Leg
        d="M226 220H1062"
        loop={LOOP}
        stops={[
          [0.05, 0],
          [0.8, 1],
        ]}
        show={[0.05, 0.82]}
      >
        <Packet label="BTC −3%" />
      </Leg>
    </svg>
  )
}

function Tall() {
  const k = 1.2
  const ys = [140, 300, 440, 580]
  const items = [
    { label: 'Cards', sub: 'from the server', icon: Server },
    { label: 'Navigator', sub: 'place · read-back', icon: Compass },
    { label: 'frameOf', sub: 'Lens 3.0 template', icon: LayoutTemplate },
    { label: 'Renderer', sub: '≤ 8 text · ≤ 4 images', icon: Ruler },
  ]
  return (
    <svg viewBox="0 0 540 900" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="gl-t" w={540} h={900} caption="Fig · From a card to the lens" k={1.3} />
      <Area x={40} y={220} w={460} h={420} label="Plugin · on your phone" dashed tone="lit" k={k} />
      {items.map((it, i) => (
        <g key={it.label}>
          <Chip
            at={{ x: 270, y: ys[i] ?? 0 }}
            w={400}
            h={64}
            k={1.1}
            label={it.label}
            sub={it.sub}
            icon={(p) => <Well c={p} icon={it.icon} tone={i ? 'lit' : 'ink'} />}
          />
          <Dot at={{ x: 52, y: ys[i] ?? 0 }} n={i + 1} k={k} />
        </g>
      ))}
      <Path d="M270 172V266" tone="lit" width={3} arrow glow />
      <Path d="M270 332V406" tone="lit" width={3} arrow glow />
      <Path d="M270 472V546" tone="lit" width={3} arrow glow />
      <Path d="M270 612V720" tone="lit" width={3} arrow glow />
      <Glasses c={{ x: 270, y: 790 }} w={260} />
    </svg>
  )
}

export function GlanceFigure({ className }: { className?: string }) {
  return (
    <FigureFrame
      name="glance"
      steps={STEPS}
      wide={<Wide />}
      tall={<Tall />}
      {...(className ? { className } : {})}
    />
  )
}
