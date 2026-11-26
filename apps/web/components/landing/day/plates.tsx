'use client'

import { type MotionValue, motion, useTransform } from 'motion/react'
import { useState } from 'react'
import { DAY, PLATES, type PlateId } from './scenes'

/**
 * The world behind the glasses (plan §R5.7). One plate per place, crossfaded
 * by scroll. Each has a sharp and a soft (pre-blurred) version: a step opens
 * with the world in focus, then the eye goes to the lens and the world softens,
 * which is the rack focus without any live blur. Where the pair is the object
 * on the table (dawn, dinner), the room stays soft behind it.
 */

const N = DAY.length
/** Where in a step the eye moves from the world to the lens (0–1 of the step). */
const LOOK_UP = 0.18
const ON_LENS = 0.42
const FADE = 0.035
/** Places seen past the pair on the table, not through it: always soft. */
const ROOM: PlateId[] = ['dawn', 'dinner']

function stepsOf(plate: PlateId) {
  return DAY.flatMap((s, i) => (s.plate === plate ? [i] : []))
}

/**
 * Keyframes for a scroll-linked transform. Motion runs these on the browser's
 * scroll timeline, which only takes offsets in [0, 1], rising: clamp them, and
 * where two land on the same offset keep the later value.
 */
function keyframes(stops: number[], values: number[]): [number[], number[]] {
  const s: number[] = []
  const v: number[] = []
  stops.forEach((stop, i) => {
    const at = Math.min(1, Math.max(0, stop))
    if (s.length && at <= s[s.length - 1]!) {
      v[v.length - 1] = values[i]!
      return
    }
    s.push(at)
    v.push(values[i]!)
  })
  return [s, v]
}

function Plate({ plate, progress }: { plate: PlateId; progress: MotionValue<number> }) {
  const steps = stepsOf(plate)
  const first = steps[0]! / N
  const last = (steps[steps.length - 1]! + 1) / N
  const [missing, setMissing] = useState(false)

  // Visible across its steps, crossfading at the edges (the first plate is there from the top,
  // the last stays to the bottom).
  const [shownAt, shownTo] = keyframes(
    first === 0 ? [0, last - FADE, last + FADE] : [first - FADE, first + FADE, last - FADE, last + FADE],
    first === 0 ? [1, 1, 0] : last >= 1 ? [0, 1, 1, 1] : [0, 1, 1, 0],
  )
  const shown = useTransform(progress, shownAt, shownTo, { clamp: true })
  // Sharp at the start of each of its steps, soft once the eye is on the lens.
  const stops: number[] = []
  const values: number[] = []
  for (const i of steps) {
    stops.push(i / N, (i + LOOK_UP) / N, (i + ON_LENS) / N)
    values.push(1, 1, 0)
  }
  const [sharpAt, sharpTo] = keyframes(stops, values)
  const sharp = useTransform(progress, sharpAt, sharpTo, { clamp: true })

  if (missing) return null
  const room = ROOM.includes(plate)
  const source = (soft: boolean) => (
    <picture>
      <source media="(orientation: portrait)" srcSet={`/scenes/${plate}-tall${soft ? '-soft' : ''}.avif`} />
      <img
        src={`/scenes/${plate}-wide${soft ? '-soft' : ''}.avif`}
        alt=""
        className="absolute inset-0 size-full object-cover"
        decoding="async"
        // The first place paints with the page; the rest load as the story reaches them.
        loading={first === 0 ? 'eager' : 'lazy'}
        onError={() => setMissing(true)}
      />
    </picture>
  )
  return (
    <motion.div className="absolute inset-0" style={{ opacity: shown }} aria-hidden>
      {source(true)}
      {!room && (
        <motion.div className="absolute inset-0" style={{ opacity: sharp }}>
          {source(false)}
        </motion.div>
      )}
    </motion.div>
  )
}

export function Plates({
  progress,
  daylight,
}: {
  progress: MotionValue<number>
  daylight: MotionValue<number>
}) {
  // Night falls over every plate as the day goes on. Even at noon the world sits a little under the
  // lens, so the display (light added on top) stays readable; the render's black rises for the copy.
  const night = useTransform(daylight, [0, 1], [0.62, 0.3])
  return (
    <div className="absolute inset-0 [background:var(--soba-stage)]">
      {(Object.keys(PLATES) as PlateId[]).map((plate) => (
        <Plate key={plate} plate={plate} progress={progress} />
      ))}
      <motion.div
        className="absolute inset-0 [background:var(--soba-stage-base)]"
        style={{ opacity: night }}
        aria-hidden
      />
      <div
        className="absolute inset-0 bg-[linear-gradient(180deg,rgb(3_5_4/0.75)_0%,rgb(3_5_4/0)_32%,rgb(3_5_4/0)_58%,rgb(3_5_4/0.82)_100%)]"
        aria-hidden
      />
      {/* A faint film grain: dark, heavily blurred plates band into blocks on 8-bit screens; noise
          dithers the steps away. One static tile, drawn once. */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.09] mix-blend-overlay"
        style={{ backgroundImage: GRAIN, backgroundSize: '180px 180px' }}
        aria-hidden
      />
    </div>
  )
}

/** A tileable noise texture (SVG turbulence), as a CSS background. */
const GRAIN = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>',
)}")`
