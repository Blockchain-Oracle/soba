/**
 * Generates the day's plates with fal.ai, from the scene bible.
 *
 *   node --env-file=.env.local scripts/scenes/generate.mjs [plates] [--orient wide|tall] [--n 3] [--seed 7]
 *
 *   plates   comma list from scenes.ts PLATES (default: all)
 *   --n      candidates per plate (default 3); each gets seed, seed+1, …
 *   --orient wide (desktop, default) or tall (phones)
 *
 * Candidates land in context/glass-refs/story/scenes/ (outside the app) with a
 * log line each (model, seed, prompt). finalize.mjs turns the chosen ones into
 * the site's AVIF plates. Needs FAL_KEY in .env.local; never prints it.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fal } from '@fal-ai/client'
import { PLATES } from '../../components/landing/day/scenes.ts'
import { ORIENT, promptFor } from './bible.mjs'

/** fal's photoreal text-to-image. One constant to switch (see the catalog at fal.ai/models). */
export const MODEL = 'fal-ai/flux-2-pro'

const OUT = new URL('../../../../../context/glass-refs/story/scenes/', import.meta.url).pathname

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const positional = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
const plates = positional[0] ? positional[0].split(',') : Object.keys(PLATES)
const orient = flag('orient', 'wide')
const n = Number(flag('n', '3'))
const seed = Number(flag('seed', '7'))

if (!process.env.FAL_KEY) {
  console.error('FAL_KEY is missing: add it to apps/web/.env.local and run with --env-file=.env.local')
  process.exit(1)
}
if (!ORIENT[orient]) throw new Error(`--orient must be ${Object.keys(ORIENT).join(' or ')}`)

fal.config({ credentials: process.env.FAL_KEY })
mkdirSync(OUT, { recursive: true })

for (const plate of plates) {
  const prompt = promptFor(plate, orient)
  const { width, height } = ORIENT[orient]
  // One plate's candidates run together; plates run one after another.
  await Promise.all(
    Array.from({ length: n }, async (_, k) => {
      const s = seed + k
      const { data, requestId } = await fal.subscribe(MODEL, {
        input: {
          prompt,
          image_size: { width, height },
          seed: s,
          output_format: 'png',
          safety_tolerance: '2',
        },
        logs: false,
      })
      const url = data.images?.[0]?.url
      if (!url) throw new Error(`${plate} seed ${s}: no image in the answer`)
      const file = `${plate}-${orient}-${s}.png`
      const bytes = Buffer.from(await (await fetch(url)).arrayBuffer())
      writeFileSync(join(OUT, file), bytes)
      appendFileSync(
        join(OUT, 'log.jsonl'),
        `${JSON.stringify({ at: new Date().toISOString(), file, plate, orient, seed: s, model: MODEL, requestId, prompt })}\n`,
      )
      console.log('saved', file, `${Math.round(bytes.length / 1024)} KB`)
    }),
  )
}
