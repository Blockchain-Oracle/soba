/**
 * The scene bible: every plate behind the glasses is asked for in the same
 * words, so the day reads as one film (plan §R5.8). The places and the light
 * come from the landing's own story table (components/landing/day/scenes.ts);
 * nothing here is invented per run.
 */
import { DAY, PLATES } from '../../components/landing/day/scenes.ts'

/** One look for every plate: first person, calm centre, Abu's render palette. */
export const STYLE = [
  'Photorealistic first-person photograph at eye level, looking straight ahead, as if through your own eyes.',
  'Shallow depth of field; the centre of the frame is calm and open, with nothing important in the middle.',
  'Cinematic colour grade: desaturated teal-green, deep soft shadows, pale smoky grey-green highlights, a muted spruce film look, gentle film grain.',
  'Natural light only, 35mm lens, quiet and real, nothing staged.',
  // Never name eyewear here: the model draws whatever is mentioned, even when told not to.
  'No text, no logos, no readable screens, no signage. No faces towards the camera: people only from behind, at a distance or out of focus. Nothing held in hands.',
].join(' ')

/** How the light reads at a step's daylight (0 night → 1 noon). */
export function lightFor(daylight) {
  if (daylight <= 0.1) return 'night, warm low candle and lamp light, deep dark corners'
  if (daylight <= 0.32) return 'dusk, the last blue light, shop windows and street lamps coming on'
  if (daylight <= 0.45) return 'dawn, soft cool blue light through the window, the room still dim'
  if (daylight <= 0.8) return 'early morning daylight, soft and low'
  return 'bright clear daytime light'
}

/** Each plate's light is the first step's that uses it. */
export function plateDaylight(plate) {
  return DAY.find((s) => s.plate === plate)?.daylight ?? 0.6
}

export const ORIENT = {
  wide: { width: 2048, height: 1152, words: 'Wide 16:9 landscape composition.' },
  tall: { width: 1152, height: 2048, words: 'Tall 9:16 portrait composition, as on a phone held upright.' },
}

export function promptFor(plate, orient) {
  const p = PLATES[plate]
  if (!p) throw new Error(`Unknown plate "${plate}". Known: ${Object.keys(PLATES).join(', ')}`)
  return [
    `${p.place[0].toUpperCase()}${p.place.slice(1)}.`,
    `${lightFor(plateDaylight(plate)).replace(/^./, (c) => c.toUpperCase())}.`,
    ORIENT[orient].words,
    STYLE,
  ].join(' ')
}
