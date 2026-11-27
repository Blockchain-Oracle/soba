'use client'

import { KeyRound, LogIn, ShieldCheck, TextCursorInput } from 'lucide-react'
import { FigureFrame } from './frame'
import { Area, Arrows, Caps, Chip, Dot, Ground, Leg, MiniLens, Note, Packet, Path, Well } from './kit'

/*
 * FIG · Linking your glasses. The lens shows a device code; you confirm it on the website; the server approves
 * the code and gives this pair its own session over the socket. No key ever goes into the plugin.
 */

const LOOP = 8
const STEPS = [
  'The lens shows an 8-character code (no 0, O, 1, I or L); it works for 10 minutes and renews itself',
  'On usesoba.xyz/link you sign in, type the code and press Link these glasses',
  'The server, asking every 3 s, sees the approval and gives this pair its own session',
  'The plugin keeps that token on the phone and Home arrives; unlinking one pair leaves the others',
]
const LABEL =
  'Linking your glasses: the lens shows the code QXT7-NA9S and usesoba.xyz/link. On the website you sign in, enter the code and press Link these glasses. Sōba’s server approves the device code and sends the glasses their own session over the socket, and Home appears on the lens.'

const CODE = ['Link these glasses', '    QXT7-NA9S', 'usesoba.xyz/link · 9:41 left']

function Wide() {
  const type = 'M352 228C392 228 392 172 424 172'
  const approve = 'M722 334C770 334 784 196 846 196'
  const session = 'M1000 336V452H196V318'
  return (
    <svg viewBox="0 0 1200 520" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="ln-w" w={1200} h={520} caption="Fig · Linking your glasses" />

      <Caps at={{ x: 196, y: 126 }} tone="lit">
        On the lens
      </Caps>
      <MiniLens at={{ x: 196, y: 228 }} w={300} lines={CODE} hint="Tap: try without an account" />

      <Area x={396} y={92} w={360} h={300} label="usesoba.xyz/link" />
      <Chip
        at={{ x: 576, y: 172 }}
        w={300}
        h={56}
        label="Sign in"
        sub="wallet · email code · Google"
        icon={(p) => <Well c={p} icon={LogIn} />}
      />
      <Chip
        at={{ x: 576, y: 254 }}
        w={300}
        h={56}
        label="Enter code"
        sub="QXT7-NA9S"
        icon={(p) => <Well c={p} icon={TextCursorInput} />}
      />
      <Chip
        at={{ x: 576, y: 334 }}
        w={300}
        h={56}
        label="Link these glasses"
        tone="lit"
        icon={(p) => <Well c={p} icon={ShieldCheck} tone="lit" />}
      />
      <Path d="M576 200V224" arrow />
      <Path d="M576 282V304" arrow />

      <Area x={822} y={92} w={354} h={300} label="Sōba server" tint />
      <Chip
        at={{ x: 1000, y: 196 }}
        w={310}
        h={60}
        label="Device code"
        sub="RFC 8628 · asks every 3 s"
        icon={(p) => <Well c={p} icon={KeyRound} />}
      />
      <Chip
        at={{ x: 1000, y: 306 }}
        w={310}
        h={60}
        label="This pair's session"
        sub="its own token"
        tone="lit"
        icon={(p) => <Well c={p} icon={ShieldCheck} tone="lit" />}
      />
      <Path d="M1000 228V274" arrow />

      <Path d={type} tone="ink" dashed arrow />
      <Note at={{ x: 372, y: 266 }} tone="muted" size={12.5} anchor="middle">
        you type it
      </Note>
      <Path d={approve} tone="lit" width={3} arrow glow />
      <Path d={session} tone="lit" width={3} arrow glow />
      <Note at={{ x: 600, y: 482 }} tone="muted" size={13}>
        over the glasses' WebSocket · no key in the plugin
      </Note>

      <Dot at={{ x: 46, y: 228 }} n={1} />
      <Dot at={{ x: 396, y: 92 }} n={2} />
      <Dot at={{ x: 790, y: 262 }} n={3} />
      <Dot at={{ x: 600, y: 452 }} n={4} />

      <Leg
        d={approve}
        loop={LOOP}
        stops={[
          [0.15, 0],
          [0.4, 1],
        ]}
        show={[0.15, 0.41]}
      >
        <Packet label="approved" />
      </Leg>
      <Leg
        d={session}
        loop={LOOP}
        stops={[
          [0.5, 0],
          [0.9, 1],
        ]}
        show={[0.5, 0.92]}
      >
        <Packet label="session" />
      </Leg>
    </svg>
  )
}

function Tall() {
  const k = 1.2
  return (
    <svg viewBox="0 0 540 1120" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="ln-t" w={540} h={1120} caption="Fig · Linking your glasses" k={1.3} />
      <MiniLens at={{ x: 270, y: 200 }} w={420} lines={CODE} hint="Tap: try without an account" />
      <Path d="M270 312V364" tone="ink" dashed arrow />
      <Area x={40} y={372} w={460} h={330} label="usesoba.xyz/link" k={k} />
      <Chip
        at={{ x: 270, y: 460 }}
        w={400}
        h={60}
        k={1.1}
        label="Sign in"
        icon={(p) => <Well c={p} icon={LogIn} />}
      />
      <Chip
        at={{ x: 270, y: 548 }}
        w={400}
        h={60}
        k={1.1}
        label="Enter code"
        icon={(p) => <Well c={p} icon={TextCursorInput} />}
      />
      <Chip
        at={{ x: 270, y: 636 }}
        w={400}
        h={60}
        k={1.1}
        label="Link these glasses"
        tone="lit"
        icon={(p) => <Well c={p} icon={ShieldCheck} tone="lit" />}
      />
      <Path d="M270 702V762" tone="lit" width={3} arrow glow />
      <Area x={40} y={770} w={460} h={250} label="Sōba server" tint k={k} />
      <Chip
        at={{ x: 270, y: 860 }}
        w={400}
        h={60}
        k={1.1}
        label="Device code"
        icon={(p) => <Well c={p} icon={KeyRound} />}
      />
      <Chip
        at={{ x: 270, y: 950 }}
        w={400}
        h={60}
        k={1.1}
        label="This pair's session"
        tone="lit"
        icon={(p) => <Well c={p} icon={ShieldCheck} tone="lit" />}
      />
      <Path d="M70 950H52V200H58" tone="lit" width={3} arrow glow />
      <Dot at={{ x: 270, y: 88 }} n={1} k={k} />
      <Dot at={{ x: 270, y: 338 }} n={2} k={k} />
      <Dot at={{ x: 270, y: 732 }} n={3} k={k} />
      <Dot at={{ x: 52, y: 1060 }} n={4} k={k} />
    </svg>
  )
}

export function LinkFigure({ className }: { className?: string }) {
  return (
    <FigureFrame
      name="link"
      steps={STEPS}
      wide={<Wide />}
      tall={<Tall />}
      {...(className ? { className } : {})}
    />
  )
}
