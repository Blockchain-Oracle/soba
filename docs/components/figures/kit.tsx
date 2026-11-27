import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/*
 * The pieces Sōba's figures are drawn from: a dot grid with its FIG caption, chips for apps and services
 * (real logos, or a lucide glyph), the G2 pair and a little lit lens as Sōba's own marks, dashed areas for
 * the parts that belong together, numbered steps, and paths that carry a packet. The lit path is the G2's
 * phosphor green: what reaches the wearer's eye, or what the wearer sends. Colours come from the page's
 * tokens, so a figure exports the same way it shows.
 */

export type Pt = { x: number; y: number }

/** Fixed rows with a stable id each (rows never reorder). */
const withRow = (lines: string[]) => lines.map((t, i) => ({ t, i, id: `row-${i}` }))
export type Tone = 'ink' | 'lit' | 'muted' | 'up' | 'down'

const TONE: Record<Tone, string> = {
  ink: 'var(--ink)',
  lit: 'var(--lit)',
  muted: 'var(--faint)',
  up: 'var(--up)',
  down: 'var(--down)',
}

export function Ground({
  id,
  w,
  h,
  caption,
  k = 1,
}: {
  id: string
  w: number
  h: number
  caption: string
  k?: number
}) {
  return (
    <>
      <defs>
        <pattern id={`${id}-dots`} width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1.1" fill="var(--grid-dot)" />
        </pattern>
        <radialGradient id={`${id}-wash`} cx="0.8" cy="0" r="0.9">
          <stop offset="0" stopColor="var(--lit)" stopOpacity="0.07" />
          <stop offset="1" stopColor="var(--lit)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={w} height={h} fill="var(--sunken)" />
      <rect width={w} height={h} fill={`url(#${id}-wash)`} />
      <rect width={w} height={h} fill={`url(#${id}-dots)`} />
      <text x="26" y="40" fontSize={12 * k} className="font-mono" letterSpacing="0.16em" fill="var(--muted)">
        {caption.toUpperCase()}
      </text>
    </>
  )
}

/** A label in the figure's small mono caps. */
export function Caps({
  at,
  children,
  anchor = 'middle',
  k = 1,
  tone = 'muted',
}: {
  at: Pt
  children: string
  anchor?: 'start' | 'middle' | 'end'
  k?: number
  tone?: Tone
}) {
  return (
    <text
      x={at.x}
      y={at.y}
      textAnchor={anchor}
      fontSize={12.5 * k}
      className="font-mono"
      letterSpacing="0.12em"
      fill={tone === 'muted' ? 'var(--muted)' : TONE[tone]}
    >
      {children.toUpperCase()}
    </text>
  )
}

/** A plain line of text in the figure (a value, a short note). */
export function Note({
  at,
  children,
  anchor = 'middle',
  k = 1,
  tone = 'ink',
  size = 14,
  mono = false,
}: {
  at: Pt
  children: string
  anchor?: 'start' | 'middle' | 'end'
  k?: number
  tone?: Tone | 'body'
  size?: number
  mono?: boolean
}) {
  return (
    <text
      x={at.x}
      y={at.y}
      textAnchor={anchor}
      fontSize={size * k}
      className={mono ? 'font-mono' : undefined}
      fill={tone === 'body' ? 'var(--body)' : tone === 'muted' ? 'var(--muted)' : TONE[tone]}
    >
      {children}
    </text>
  )
}

/** A real logo in a round coin (public/logos). */
export function Coin({
  at,
  logo,
  r = 18,
  tile = false,
}: {
  at?: Pt
  logo: string
  r?: number
  tile?: boolean
}) {
  const p = at ?? { x: 0, y: 0 }
  const size = r * (tile ? 1.15 : 1.4)
  const src = logo.includes('.') ? `/logos/${logo}` : `/logos/${logo}.svg`
  return (
    <g>
      <circle
        cx={p.x}
        cy={p.y}
        r={r}
        fill={tile ? '#fff' : 'var(--raised)'}
        stroke="var(--rule)"
        strokeWidth="1.2"
      />
      <clipPath id={`coin-${logo}-${Math.round(p.x)}-${Math.round(p.y)}`}>
        <circle cx={p.x} cy={p.y} r={r - 1} />
      </clipPath>
      <image
        href={src}
        x={p.x - size / 2}
        y={p.y - size / 2}
        width={size}
        height={size}
        clipPath={`url(#coin-${logo}-${Math.round(p.x)}-${Math.round(p.y)})`}
      />
    </g>
  )
}

/** A lucide glyph drawn inside a figure (nested svg), centred on a point. */
export function Glyph({
  icon: Icon,
  at,
  size = 20,
  tone = 'ink',
}: {
  icon: LucideIcon
  at: Pt
  size?: number
  tone?: Tone
}) {
  return (
    <Icon
      x={at.x - size / 2}
      y={at.y - size / 2}
      width={size}
      height={size}
      color={TONE[tone]}
      strokeWidth={1.8}
    />
  )
}

/** An app, a service or a part of Sōba: a rounded chip with its mark and name (and an optional second line). */
export function Chip({
  at,
  label,
  sub,
  logo,
  tile = false,
  icon,
  w = 190,
  h = 58,
  tone = 'ink',
  k = 1,
}: {
  at: Pt
  label: string
  sub?: string
  logo?: string
  /** Put the logo on a white tile (single-colour marks that vanish on dark). */
  tile?: boolean
  /** A drawn mark instead of a logo file, centred where the coin would be. */
  icon?: (c: Pt) => ReactNode
  w?: number
  h?: number
  tone?: 'ink' | 'lit'
  k?: number
}) {
  const lit = tone === 'lit'
  const mark = logo || icon
  const c = { x: at.x - w / 2 + 30, y: at.y }
  const tx = mark ? at.x - w / 2 + 58 : at.x
  const anchor = mark ? 'start' : 'middle'
  return (
    <g>
      {lit ? (
        <rect
          x={at.x - w / 2 - 4}
          y={at.y - h / 2 - 4}
          width={w + 8}
          height={h + 8}
          rx="20"
          fill="none"
          stroke="var(--lit)"
          strokeOpacity="0.14"
          strokeWidth="6"
        />
      ) : null}
      <rect
        x={at.x - w / 2}
        y={at.y - h / 2}
        width={w}
        height={h}
        rx="16"
        fill="var(--surface)"
        stroke={lit ? 'var(--lit)' : 'var(--rule)'}
        strokeOpacity={lit ? 0.85 : 1}
        strokeWidth={lit ? 1.8 : 1.2}
      />
      {logo ? <Coin at={c} logo={logo} r={17} tile={tile} /> : null}
      {icon ? icon(c) : null}
      {sub ? (
        <>
          <text
            x={tx}
            y={at.y - 3 * k}
            textAnchor={anchor}
            fontSize={16 * k}
            fontWeight={500}
            fill="var(--ink)"
          >
            {label}
          </text>
          <text
            x={tx}
            y={at.y + 15 * k}
            textAnchor={anchor}
            fontSize={11.5 * k}
            className="font-mono"
            fill="var(--muted)"
          >
            {sub}
          </text>
        </>
      ) : (
        <text
          x={tx}
          y={at.y + 5.5 * k}
          textAnchor={anchor}
          fontSize={16 * k}
          fontWeight={500}
          fill="var(--ink)"
        >
          {label}
        </text>
      )}
    </g>
  )
}

/** A round icon well for a chip: a lucide glyph on the raised fill. */
export function Well({
  c,
  icon,
  tone = 'ink',
  r = 17,
}: {
  c: Pt
  icon: LucideIcon
  tone?: Tone
  r?: number
}) {
  return (
    <g>
      <circle
        cx={c.x}
        cy={c.y}
        r={r}
        fill={tone === 'lit' ? 'var(--lit-soft)' : 'var(--raised)'}
        stroke={tone === 'lit' ? 'var(--lit)' : 'var(--rule)'}
        strokeOpacity={tone === 'lit' ? 0.6 : 1}
        strokeWidth="1.2"
      />
      <Glyph icon={icon} at={c} size={r * 1.05} tone={tone} />
    </g>
  )
}

/** Sōba's mark: a tiny lit lens, 2:1 like the G2 display. */
export function LensMark({ c, w = 34 }: { c: Pt; w?: number }) {
  const h = w / 2
  const k = w / 32
  return (
    <g transform={`translate(${c.x - w / 2} ${c.y - h / 2})`}>
      <rect
        width={w}
        height={h}
        rx={4 * k}
        fill="var(--lens-ground)"
        stroke="var(--lens)"
        strokeOpacity="0.35"
      />
      <rect x={5 * k} y={4 * k} width={15 * k} height={1.8 * k} rx={0.9 * k} fill="var(--lens)" />
      <rect
        x={5 * k}
        y={7.2 * k}
        width={10 * k}
        height={1.8 * k}
        rx={0.9 * k}
        fill="var(--lens)"
        opacity="0.7"
      />
      <rect
        x={5 * k}
        y={10.4 * k}
        width={6 * k}
        height={1.8 * k}
        rx={0.9 * k}
        fill="var(--lens)"
        opacity="0.4"
      />
    </g>
  )
}

/**
 * The G2 pair, front on: two soft rectangular lenses on a thin bridge, temples going back. `lit` puts a few
 * lines of green light in the right lens (the G2 shows in both; one reads better small).
 */
export function Glasses({
  c,
  w = 220,
  lit = true,
  lines,
}: {
  c: Pt
  w?: number
  lit?: boolean
  lines?: string[]
}) {
  const k = w / 220
  const lw = 92 * k
  const lh = 58 * k
  const gap = 18 * k
  const y = c.y - lh / 2
  const left = c.x - gap / 2 - lw
  const right = c.x + gap / 2
  const lens = (x: number) => (
    <rect
      x={x}
      y={y}
      width={lw}
      height={lh}
      rx={20 * k}
      fill="var(--lens-ground)"
      stroke="var(--ink)"
      strokeOpacity="0.85"
      strokeWidth={3.2 * k}
    />
  )
  return (
    <g>
      <path
        d={`M${left} ${y + 12 * k}L${left - 26 * k} ${y + 4 * k}M${right + lw} ${y + 12 * k}L${right + lw + 26 * k} ${y + 4 * k}`}
        stroke="var(--ink)"
        strokeOpacity="0.7"
        strokeWidth={3 * k}
        strokeLinecap="round"
      />
      <path
        d={`M${left + lw - 2 * k} ${y + 16 * k}Q${c.x} ${y + 4 * k} ${right + 2 * k} ${y + 16 * k}`}
        fill="none"
        stroke="var(--ink)"
        strokeOpacity="0.85"
        strokeWidth={3 * k}
      />
      {lens(left)}
      {lens(right)}
      {lit ? (
        <g>
          <rect
            x={right + 4 * k}
            y={y + 4 * k}
            width={lw - 8 * k}
            height={lh - 8 * k}
            rx={16 * k}
            fill="var(--lens)"
            opacity="0.06"
          />
          {withRow(lines ?? ['', '', '']).map(({ t, i, id }) =>
            t ? (
              <text
                key={id}
                x={right + 12 * k}
                y={y + (19 + i * 14) * k}
                fontSize={10 * k}
                className="font-lens"
                fill="var(--lens)"
                opacity={1 - i * 0.25}
              >
                {t}
              </text>
            ) : (
              <rect
                key={id}
                x={right + 12 * k}
                y={y + (13 + i * 12) * k}
                width={(56 - i * 16) * k}
                height={3.6 * k}
                rx={1.8 * k}
                fill="var(--lens)"
                opacity={1 - i * 0.28}
              />
            ),
          )}
        </g>
      ) : null}
    </g>
  )
}

/**
 * A small lens screen inside a figure: green lines on black glass, 2:1, with the last line as the hint.
 * Text only (the figure explains a flow; the real screens are the captures on the pages).
 */
export function MiniLens({
  at,
  w = 220,
  lines,
  hint,
  focus,
  k = 1,
}: {
  at: Pt
  w?: number
  lines: string[]
  hint?: string
  /** The selected line (drawn in a box, as the lens does). */
  focus?: number
  k?: number
}) {
  const h = w / 2
  const x = at.x - w / 2
  const y = at.y - h / 2
  const fs = Math.max(10, w / 17) * k
  return (
    <g>
      <rect
        x={x - 3}
        y={y - 3}
        width={w + 6}
        height={h + 6}
        rx="15"
        fill="none"
        stroke="var(--lens)"
        strokeOpacity="0.12"
        strokeWidth="6"
      />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="12"
        fill="var(--lens-ground)"
        stroke="var(--lens)"
        strokeOpacity="0.55"
        strokeWidth="1.3"
      />
      {withRow(lines).map(({ t, i, id }) => {
        const ly = y + 22 * k + i * fs * 1.45
        return (
          <g key={id}>
            {focus === i ? (
              <rect
                x={x + 8}
                y={ly - fs * 1.02}
                width={w - 16}
                height={fs * 1.38}
                rx="4"
                fill="none"
                stroke="var(--lens)"
                strokeWidth="1.2"
              />
            ) : null}
            <text x={x + 13} y={ly} fontSize={fs} className="font-lens" fill="var(--lens)">
              {t}
            </text>
          </g>
        )
      })}
      {hint ? (
        <text
          x={x + 13}
          y={y + h - 11}
          fontSize={fs * 0.86}
          className="font-lens"
          fill="var(--lens)"
          opacity="0.75"
        >
          {hint}
        </text>
      ) : null}
    </g>
  )
}

/** A path, in one of the figure's tones. */
export function Path({
  d,
  tone = 'ink',
  dashed = false,
  width = 2,
  arrow = false,
  glow = false,
}: {
  d: string
  tone?: Tone
  dashed?: boolean
  width?: number
  arrow?: boolean
  /** A soft bloom under a lit path. */
  glow?: boolean
}) {
  const color = TONE[tone]
  return (
    <g>
      {glow ? (
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeOpacity="0.16"
          strokeWidth={width + 7}
          strokeLinecap="round"
        />
      ) : null}
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dashed ? '6 7' : undefined}
        strokeLinecap="round"
        strokeLinejoin="round"
        markerEnd={arrow ? `url(#arrow-${tone})` : undefined}
      />
    </g>
  )
}

/** Arrowheads for each tone; put once in a figure's <svg>. */
export function Arrows() {
  return (
    <defs>
      {(Object.keys(TONE) as Tone[]).map((tone) => (
        <marker
          key={tone}
          id={`arrow-${tone}`}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="8"
          markerHeight="8"
          orient="auto-start-reverse"
        >
          <path
            d="M1 1L9 5L1 9"
            fill="none"
            stroke={TONE[tone]}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </marker>
      ))}
    </defs>
  )
}

/** A step number sitting on a path: the lit dot with a dark number. */
export function Dot({ at, n, k = 1 }: { at: Pt; n: number; k?: number }) {
  return (
    <g>
      <circle cx={at.x} cy={at.y} r={14 * k} fill="var(--sunken)" />
      <circle cx={at.x} cy={at.y} r={11.5 * k} fill="var(--lit)" />
      <text
        x={at.x}
        y={at.y + 4.5 * k}
        textAnchor="middle"
        fontSize={12.5 * k}
        className="font-mono"
        fontWeight={600}
        fill="var(--on-lit)"
      >
        {n}
      </text>
    </g>
  )
}

/** A dashed area: parts that belong together (on your phone, Sōba's server). */
export function Area({
  x,
  y,
  w,
  h,
  label,
  dashed = false,
  tint = false,
  k = 1,
  tone = 'muted',
}: {
  x: number
  y: number
  w: number
  h: number
  label: string
  dashed?: boolean
  tint?: boolean
  k?: number
  tone?: Tone
}) {
  return (
    <g>
      {tint ? <rect x={x} y={y} width={w} height={h} rx="26" fill="var(--surface)" opacity="0.7" /> : null}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="26"
        fill="none"
        stroke={tone === 'lit' ? 'var(--lit)' : 'var(--rule)'}
        strokeOpacity={tone === 'lit' ? 0.45 : 1}
        strokeWidth="1.3"
        strokeDasharray={dashed ? '6 6' : undefined}
      />
      <Caps at={{ x: x + 24, y: y + 32 }} anchor="start" k={k} tone={tone}>
        {label}
      </Caps>
    </g>
  )
}

/**
 * One packet's part of a looping journey. `stops` are [moment, place] pairs: the moment as a fraction of the
 * loop, the place as a fraction of `d`. The packet holds still between two stops at the same place (a wait)
 * and shows only during `show`. Several packets on one loop make one continuous trip (SMIL, so it also runs
 * inside an exported SVG).
 */
export function Leg({
  d,
  loop,
  stops,
  show,
  children,
}: {
  d: string
  loop: number
  stops: [number, number][]
  show: [number, number]
  children: ReactNode
}) {
  const first = stops[0] ?? [0, 0]
  const last = stops[stops.length - 1] ?? [1, 1]
  const times = [0, ...stops.map(([t]) => t), 1].map((t) => t.toFixed(4)).join(';')
  const points = [first[1], ...stops.map(([, p]) => p), last[1]].map((p) => p.toFixed(4)).join(';')
  return (
    <g opacity="0" className="motion-reduce:hidden">
      <animateMotion
        dur={`${loop}s`}
        repeatCount="indefinite"
        path={d}
        keyPoints={points}
        keyTimes={times}
        calcMode="linear"
      />
      <animate
        attributeName="opacity"
        dur={`${loop}s`}
        repeatCount="indefinite"
        values="0;1;0"
        keyTimes={`0;${show[0].toFixed(4)};${show[1].toFixed(4)}`}
        calcMode="discrete"
      />
      {children}
    </g>
  )
}

/** A packet: a small pill with a few words, centred on the path it rides. */
export function Packet({ label, tone = 'lit', w }: { label: string; tone?: Tone; w?: number }) {
  const width = w ?? Math.max(46, label.length * 7.4 + 22)
  const lit = tone === 'lit'
  return (
    <g>
      <rect
        x={-width / 2}
        y={-12}
        width={width}
        height={24}
        rx={12}
        fill={lit ? 'var(--lit)' : 'var(--raised)'}
        stroke={lit ? 'none' : TONE[tone]}
        strokeWidth="1.2"
      />
      <text
        x={0}
        y={4.2}
        textAnchor="middle"
        fontSize={11.5}
        className="font-mono"
        fontWeight={600}
        fill={lit ? 'var(--on-lit)' : TONE[tone]}
      >
        {label}
      </text>
    </g>
  )
}

/** A light that blinks on once per loop (a check passing, a block landing). */
export function Blink({
  loop,
  at: [a, b],
  children,
}: {
  loop: number
  at: [number, number]
  children: ReactNode
}) {
  return (
    <g opacity="0">
      <animate
        attributeName="opacity"
        dur={`${loop}s`}
        repeatCount="indefinite"
        values="0;1;0"
        keyTimes={`0;${a.toFixed(4)};${b.toFixed(4)}`}
        calcMode="discrete"
      />
      {children}
    </g>
  )
}
