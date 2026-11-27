'use client'

import { KeyRound, Link2, Lock, ShieldCheck, Smartphone } from 'lucide-react'
import { FigureFrame } from './frame'
import { Arrows, Caps, Chip, Dot, Ground, Note, Path, Well } from './kit'

/*
 * FIG · Who holds what. Each kind of app gives Sōba something narrower than your money: a trade-only key, an
 * agent or session key that can't withdraw, or a wallet session where you approve every send. Keys sit in the
 * vault under their own data key; the glasses plugin holds none.
 */

const STEPS = [
  'Exchanges: a key you make, checked live; a key that can withdraw is refused',
  'Hyperliquid and Polymarket: an agent or session key you approve, for 180 days, that can’t withdraw',
  'Wallets: a TON Connect or WalletConnect session, never a key; you approve every send on your phone',
  'Every secret is sealed in the vault (AES-256-GCM, its own data key); the plugin holds only its session',
]
const LABEL =
  'Who holds what: exchanges give Sōba a trade-only API key; Hyperliquid an agent key and Polymarket a session key, both approved by you, valid 180 days and unable to withdraw; Gram and Trust Wallet only a wallet session, with every send approved in your wallet. All are sealed in Sōba’s vault with AES-256-GCM. The glasses plugin holds no keys.'

const COLS = [
  {
    label: 'Exchanges',
    sub: 'Binance · Bybit · OKX · Coinbase',
    logo: 'binance.svg',
    holds: 'API key',
    how: 'trade only · checked live',
    icon: KeyRound,
    note: 'withdraw keys refused',
  },
  {
    label: 'Hyperliquid',
    sub: 'perps',
    logo: 'hyperliquid.png',
    holds: 'Agent key',
    how: 'your wallet approves · 180 d',
    icon: ShieldCheck,
    note: 'can’t withdraw',
  },
  {
    label: 'Polymarket',
    sub: 'prediction markets',
    logo: 'polymarket.png',
    holds: 'Session key',
    how: 'you authorise · 180 d',
    icon: ShieldCheck,
    note: 'can’t withdraw · claims on the website',
  },
  {
    label: 'Wallets',
    sub: 'Gram · Trust',
    logo: 'trust.svg',
    holds: 'Wallet session',
    how: 'TON Connect · WalletConnect',
    icon: Link2,
    note: 'you approve every send',
  },
]

function Wide() {
  const xs = [165, 455, 745, 1035]
  return (
    <svg viewBox="0 0 1200 600" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="ky-w" w={1200} h={600} caption="Fig · Who holds what" />
      <Caps at={{ x: 46, y: 104 }} anchor="start">
        Your apps
      </Caps>
      <Caps at={{ x: 46, y: 222 }} anchor="start">
        What Sōba holds
      </Caps>
      {COLS.map((c, i) => {
        const x = xs[i] ?? 0
        return (
          <g key={c.label}>
            <Chip at={{ x, y: 150 }} w={262} h={60} label={c.label} sub={c.sub} logo={c.logo} />
            <Path d={`M${x} 181V236`} tone="ink" arrow />
            <Chip
              at={{ x, y: 270 }}
              w={262}
              h={60}
              label={c.holds}
              sub={c.how}
              icon={(p) => <Well c={p} icon={c.icon} tone="lit" />}
            />
            <Note at={{ x, y: 330 }} tone="muted" size={13}>
              {c.note}
            </Note>
            <Path d={`M${x} 346C${x} 400 600 392 600 ${434}`} tone="lit" width={2.4} arrow glow />
          </g>
        )
      })}
      <Chip
        at={{ x: 600, y: 470 }}
        w={460}
        h={66}
        label="Sōba vault"
        sub="AES-256-GCM · a data key per secret · master key outside the DB"
        tone="lit"
        icon={(p) => <Well c={p} icon={Lock} tone="lit" />}
      />
      <Chip
        at={{ x: 600, y: 556 }}
        w={460}
        h={50}
        label="The glasses plugin: no keys, only its session"
        icon={(p) => <Well c={p} icon={Smartphone} r={15} />}
      />
      {xs.map((x, i) => (
        <Dot key={x} at={{ x: x - 150, y: 270 }} n={i + 1} />
      ))}
    </svg>
  )
}

function Tall() {
  return (
    <svg viewBox="0 0 540 1180" className="block h-auto w-full" role="img" aria-label={LABEL}>
      <Arrows />
      <Ground id="ky-t" w={540} h={1180} caption="Fig · Who holds what" k={1.3} />
      {COLS.map((c, i) => {
        const y = 110 + i * 210
        return (
          <g key={c.label}>
            <Chip
              at={{ x: 270, y: y + 30 }}
              w={440}
              h={60}
              k={1.1}
              label={c.label}
              sub={c.sub}
              logo={c.logo}
            />
            <Chip
              at={{ x: 270, y: y + 112 }}
              w={440}
              h={60}
              k={1.1}
              label={c.holds}
              sub={c.how}
              icon={(p) => <Well c={p} icon={c.icon} tone="lit" />}
            />
            <Path d={`M270 ${y + 61}V${y + 80}`} arrow />
            <Note at={{ x: 270, y: y + 170 }} tone="muted" size={14}>
              {c.note}
            </Note>
            <Dot at={{ x: 40, y: y + 112 }} n={i + 1} k={1.2} />
          </g>
        )
      })}
      <Chip
        at={{ x: 270, y: 1000 }}
        w={460}
        h={70}
        k={1.1}
        label="Sōba vault"
        sub="AES-256-GCM"
        tone="lit"
        icon={(p) => <Well c={p} icon={Lock} tone="lit" />}
      />
      <Chip
        at={{ x: 270, y: 1100 }}
        w={460}
        h={56}
        k={1.05}
        label="Plugin: no keys"
        icon={(p) => <Well c={p} icon={Smartphone} r={15} />}
      />
    </svg>
  )
}

export function KeysFigure({ className }: { className?: string }) {
  return (
    <FigureFrame
      name="keys"
      steps={STEPS}
      wide={<Wide />}
      tall={<Tall />}
      {...(className ? { className } : {})}
    />
  )
}
