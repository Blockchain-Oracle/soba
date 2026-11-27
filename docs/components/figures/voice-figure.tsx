'use client'

import { Mic } from 'lucide-react'
import { FigureFrame } from './frame'
import {
  Area,
  Arrows,
  Caps,
  Chip,
  Dot,
  Glasses,
  Ground,
  Leg,
  MiniLens,
  Note,
  Packet,
  Path,
  Well,
} from './kit'

/*
 * FIG · Hold to talk. The glasses' mics stream 16 kHz audio over the socket; ElevenLabs writes it down while you
 * speak; OpenAI reads what you meant against your own numbers; the answer or a ready read-back comes back to the
 * lens. Voice fills the ticket; a tap, or a spoken "yes" with its 5 s bar, sends it.
 */

const LOOP = 9
const STEPS = [
  'Hold the temple and speak; the glasses’ mics open on the press, so the first word isn’t lost',
  '16 kHz audio goes over the socket; ElevenLabs Scribe writes it down live, the caption shows on the lens',
  'OpenAI reads what you meant against your own apps and numbers: an answer, an alert, a rule or a trade',
  'A trade comes back as a ready read-back; Tap, or say "yes" and let the 5 s bar run, to send it',
]
const LABEL =
  'Hold to talk: hold the G2 temple and say close half my ETH. Audio streams to Sōba’s server, ElevenLabs turns it into text shown live on the lens, OpenAI reads the intent, and the lens shows a ready read-back, Close 50% of ETH short, which a tap or a spoken yes sends.'

function Wide() {
  const up = 'M196 300C196 330 280 330 300 330H470'
  const stt = 'M684 236H760'
  const down = 'M1000 330V420H560'
  return (
    <svg viewBox="0 0 1200 560" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="vo-w" w={1200} h={560} caption="Fig · Hold to talk" />

      <Glasses c={{ x: 196, y: 214 }} w={230} lines={['Listening...', '"close half', ' my ETH"']} />
      <Caps at={{ x: 196, y: 128 }} tone="lit">
        Hold the temple
      </Caps>
      <Note at={{ x: 196, y: 286 }} tone="muted" size={13}>
        release to finish · double-tap cancels
      </Note>

      <Area x={440} y={96} w={736} h={290} label="Sōba server" tint />
      <Chip
        at={{ x: 578, y: 236 }}
        w={212}
        h={64}
        label="Live audio"
        sub="16 kHz · ≤ 20 s"
        icon={(p) => <Well c={p} icon={Mic} tone="lit" />}
      />
      <Chip
        at={{ x: 820, y: 236 }}
        w={220}
        h={64}
        label="ElevenLabs"
        sub="scribe_v3_live"
        logo="elevenlabs.svg"
        tile
      />
      <Chip
        at={{ x: 1052, y: 236 }}
        w={200}
        h={64}
        label="OpenAI"
        sub="reads the intent"
        logo="openai.svg"
        tile
      />
      <Path d={stt} tone="lit" width={3} arrow glow />
      <Path d="M930 236H948" tone="lit" width={3} arrow glow />
      <Note at={{ x: 820, y: 318 }} tone="muted" size={12.5}>
        caption back to the lens every 250 ms
      </Note>
      <Note at={{ x: 1052, y: 318 }} tone="muted" size={12.5}>
        your apps, your numbers
      </Note>

      <MiniLens
        at={{ x: 400, y: 470 }}
        w={300}
        lines={['Close 50% of ETH short', '3,492 ETH · at market', '━━━━━─── Sends in 3s']}
        hint="Tap: send · Double-tap: stop"
      />
      <Caps at={{ x: 620, y: 452 }} tone="lit" anchor="start">
        ready read-back
      </Caps>
      <Note at={{ x: 620, y: 478 }} tone="muted" size={13} anchor="start">
        a tap, or "yes" + 5 s bar, sends it
      </Note>
      <Note at={{ x: 620, y: 500 }} tone="muted" size={13} anchor="start">
        never withdrawals · never moves between apps · ≤ $1,000 spoken
      </Note>

      <Path d={up} tone="lit" width={3} arrow glow />
      <Path d={down} tone="lit" width={3} arrow glow />

      <Dot at={{ x: 82, y: 214 }} n={1} />
      <Dot at={{ x: 380, y: 330 }} n={2} />
      <Dot at={{ x: 1052, y: 176 }} n={3} />
      <Dot at={{ x: 760, y: 420 }} n={4} />

      <Leg
        d={up}
        loop={LOOP}
        stops={[
          [0.04, 0],
          [0.24, 1],
        ]}
        show={[0.04, 0.25]}
      >
        <Packet label="PCM" />
      </Leg>
      <Leg
        d="M578 236H1052"
        loop={LOOP}
        stops={[
          [0.27, 0],
          [0.55, 1],
        ]}
        show={[0.27, 0.56]}
      >
        <Packet label="close half my ETH" />
      </Leg>
      <Leg
        d={down}
        loop={LOOP}
        stops={[
          [0.6, 0],
          [0.86, 1],
        ]}
        show={[0.6, 0.88]}
      >
        <Packet label="read-back" />
      </Leg>
    </svg>
  )
}

function Tall() {
  const k = 1.2
  return (
    <svg viewBox="0 0 540 1120" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="vo-t" w={540} h={1120} caption="Fig · Hold to talk" k={1.3} />
      <Glasses c={{ x: 270, y: 170 }} w={300} lines={['Listening...', '"close half', ' my ETH"']} />
      <Path d="M270 250V316" tone="lit" width={3} arrow glow />
      <Area x={40} y={324} w={460} h={360} label="Sōba server" tint k={k} />
      <Chip
        at={{ x: 270, y: 410 }}
        w={400}
        h={64}
        k={1.1}
        label="Live audio"
        sub="16 kHz · ≤ 20 s"
        icon={(p) => <Well c={p} icon={Mic} tone="lit" />}
      />
      <Chip
        at={{ x: 270, y: 506 }}
        w={400}
        h={64}
        k={1.1}
        label="ElevenLabs"
        sub="speech to text"
        logo="elevenlabs.svg"
        tile
      />
      <Chip
        at={{ x: 270, y: 602 }}
        w={400}
        h={64}
        k={1.1}
        label="OpenAI"
        sub="reads the intent"
        logo="openai.svg"
        tile
      />
      <Path d="M270 442V472" arrow />
      <Path d="M270 538V568" arrow />
      <Path d="M270 684V760" tone="lit" width={3} arrow glow />
      <MiniLens
        at={{ x: 270, y: 880 }}
        w={420}
        lines={['Close 50% of ETH short', '3,492 ETH · at market', '━━━━━─── Sends in 3s']}
        hint="Tap: send · Double-tap: stop"
      />
      <Dot at={{ x: 270, y: 80 }} n={1} k={k} />
      <Dot at={{ x: 270, y: 284 }} n={2} k={k} />
      <Dot at={{ x: 470, y: 602 }} n={3} k={k} />
      <Dot at={{ x: 270, y: 722 }} n={4} k={k} />
    </svg>
  )
}

export function VoiceFigure({ className }: { className?: string }) {
  return (
    <FigureFrame
      name="voice"
      steps={STEPS}
      wide={<Wide />}
      tall={<Tall />}
      {...(className ? { className } : {})}
    />
  )
}
