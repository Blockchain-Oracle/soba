/**
 * Turns the chosen candidates into the site's plates (plan §R5.7):
 *
 *   node scripts/scenes/finalize.mjs
 *
 * Reads context/glass-refs/story/scenes/chosen.json, e.g.
 *   { "train": { "wide": "train-wide-8.png", "tall": "train-tall-8.png" }, … }
 * and writes, per plate and orientation, into public/scenes/:
 *   <plate>-<orient>.avif        sharp, for the moment you look up
 *   <plate>-<orient>-soft.avif   pre-blurred, for when the eye is on the lens
 *                                (a crossfade between the two is the rack focus; no live blur)
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const SRC = new URL('../../../../../context/glass-refs/story/scenes/', import.meta.url).pathname
const OUT = new URL('../../public/scenes/', import.meta.url).pathname
const SIZE = { wide: { width: 2400, height: 1350 }, tall: { width: 1080, height: 1920 } }

const chosen = JSON.parse(readFileSync(join(SRC, 'chosen.json'), 'utf8'))
mkdirSync(OUT, { recursive: true })

for (const [plate, files] of Object.entries(chosen)) {
  for (const [orient, file] of Object.entries(files)) {
    const size = SIZE[orient]
    if (!size) throw new Error(`${plate}: unknown orientation "${orient}"`)
    const base = sharp(join(SRC, file)).resize({ ...size, fit: 'cover' })
    await base
      .clone()
      .avif({ quality: 52, effort: 6 })
      .toFile(join(OUT, `${plate}-${orient}.avif`))
    // The soft plate is small: blur hides resolution, so half size is plenty. Its smooth
    // gradients band into blocks at low quality, and a blurred image costs little at high
    // quality, so it's saved near-lossless with full colour.
    await base
      .clone()
      .resize({ width: Math.round(size.width / 2), height: Math.round(size.height / 2) })
      .blur(14)
      .avif({ quality: 82, effort: 6, chromaSubsampling: '4:4:4' })
      .toFile(join(OUT, `${plate}-${orient}-soft.avif`))
    console.log('plate', plate, orient)
  }
}
