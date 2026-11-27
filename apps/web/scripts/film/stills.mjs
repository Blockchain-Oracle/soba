/**
 * The film's stills (plan R7, Part B), from the prompt bible, with fal.ai.
 *
 *   node --env-file=.env.local scripts/film/stills.mjs [chapters] [--n 2] [--seed 11]
 *
 * Candidates land in context/glass-refs/film/footage/ (outside the app) with a
 * log line each (model, seed, prompt, cost). clips.mjs animates the chosen one.
 * Needs FAL_KEY in .env.local; never prints it.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fal } from '@fal-ai/client'
import { chapterIds, OUT, stillPrompt } from './bible.mjs'

/** fal's model for photoreal stills (catalog checked 27 Nov: $0.15 an image at 2K). */
export const STILL_MODEL = 'fal-ai/nano-banana-pro'
const STILL_USD = 0.15

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const positional = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
const ids = positional[0] ? positional[0].split(',') : chapterIds()
const n = Number(flag('n', '2'))
const seed = Number(flag('seed', '11'))

if (!process.env.FAL_KEY) {
  console.error('FAL_KEY is missing: add it to apps/web/.env.local and run with --env-file=.env.local')
  process.exit(1)
}
fal.config({ credentials: process.env.FAL_KEY })
mkdirSync(OUT, { recursive: true })

let spent = 0
await Promise.all(
  ids.map(async (id) => {
    const prompt = stillPrompt(id)
    const { data, requestId } = await fal.subscribe(STILL_MODEL, {
      input: { prompt, num_images: n, aspect_ratio: '16:9', resolution: '2K', output_format: 'png', seed },
      logs: false,
    })
    const images = data.images ?? []
    if (!images.length) throw new Error(`${id}: no image in the answer`)
    for (const [k, img] of images.entries()) {
      const file = `${id}-still-${seed}-${k}.png`
      const bytes = Buffer.from(await (await fetch(img.url)).arrayBuffer())
      writeFileSync(join(OUT, file), bytes)
      spent += STILL_USD
      appendFileSync(
        join(OUT, 'log.jsonl'),
        `${JSON.stringify({ at: new Date().toISOString(), file, id, kind: 'still', model: STILL_MODEL, seed, requestId, usd: STILL_USD, prompt })}\n`,
      )
      console.log('saved', file, `${Math.round(bytes.length / 1024)} KB`)
    }
  }),
)
console.log(`stills: ~$${spent.toFixed(2)}`)
