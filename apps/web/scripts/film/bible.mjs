/**
 * The film's prompt bible (plan R7, Part B): every still and clip is asked for
 * in the same words, from the landing's own chapter table
 * (components/landing/film/chapters.ts). Nothing is invented per run.
 */
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CHAPTERS } from '../../components/landing/film/chapters.ts'

/**
 * Where candidates land: the project's research folder, outside the app. Found by walking up
 * from here, so it's the same folder from the main checkout and from a worktree.
 */
function researchRoot() {
  let dir = dirname(fileURLToPath(import.meta.url))
  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, 'context', 'glass-refs')))
      return join(dir, 'context', 'glass-refs', 'film', 'footage')
    dir = dirname(dir)
  }
  throw new Error('context/glass-refs not found above this script')
}
export const OUT = researchRoot()

/** One look for the whole day: through the wearer's own eyes, graded to Abu's glasses render. */
const STYLE = [
  'Photorealistic first-person point-of-view photograph at eye level, looking straight ahead through your own eyes.',
  'The upper middle of the frame is calm, open and uncluttered.',
  'Cinematic colour grade: desaturated teal-green, deep soft shadows, pale smoky grey-green highlights, a muted spruce film look, gentle film grain.',
  'Natural light, 28mm lens, quiet and real, nothing staged, realistic skin and hands.',
  // Never name eyewear: models draw whatever is mentioned, even when told not to.
  'No text, no logos, no readable screens or signage. People only from behind, at a distance or out of focus; no faces towards the camera.',
].join(' ')

const MOTION_STYLE = [
  'Handheld first-person shot, slow and steady, the camera only drifts gently as a person would look.',
  'Natural motion, no cuts, no zoom, no camera shake, no text appearing, nothing added.',
].join(' ')

export const NEGATIVE =
  'glasses, eyewear, spectacles, sunglasses, text, letters, captions, logo, watermark, cartoon, illustration, distorted hands, extra fingers, face looking at camera'

function lightFor(daylight) {
  if (daylight <= 0.1) return 'night, warm low candle light, deep dark corners'
  if (daylight <= 0.32) return 'dusk, the last blue light, shop windows and street lamps glowing'
  if (daylight <= 0.45) return 'dawn, soft cool blue light through the window, the room still dim'
  if (daylight <= 0.8) return 'morning daylight, soft and low'
  return 'bright clear daytime light'
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

function chapter(id) {
  const c = CHAPTERS.find((x) => x.id === id)
  if (!c) throw new Error(`Unknown chapter "${id}". Known: ${CHAPTERS.map((x) => x.id).join(', ')}`)
  return c
}

export const chapterIds = () => CHAPTERS.map((c) => c.id)

export function stillPrompt(id) {
  const c = chapter(id)
  return [
    `${cap(c.place)}.`,
    `In the lower part of the frame, ${c.hands}.`,
    `${cap(lightFor(c.daylight))}.`,
    'Wide 16:9.',
    STYLE,
  ].join(' ')
}

export function motionPrompt(id) {
  const c = chapter(id)
  return [
    `First-person view: ${c.place}.`,
    `${cap(c.motion)}.`,
    `${cap(lightFor(c.daylight))}.`,
    MOTION_STYLE,
  ].join(' ')
}
