/**
 * The film's clips (plan R7, Part B): each chosen still animated into a short,
 * steady first-person clip with fal.ai image-to-video.
 *
 *   node --env-file=.env.local scripts/film/clips.mjs dawn=dawn-still-11-0.png,train=... [--n 1] [--seconds 6] [--model fast|full]
 *
 * Clips land in context/glass-refs/film/footage/ with a log line each (model,
 * seed, prompt, cost). finalize.mjs encodes the chosen ones for the site.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fal } from '@fal-ai/client'
import { motionPrompt, NEGATIVE, OUT } from './bible.mjs'

/** Veo 3.1 (catalog checked 27 Nov): Fast is $0.10/s at 1080p without audio, the full model $0.20/s. */
const MODELS = {
  fast: { id: 'fal-ai/veo3.1/fast/image-to-video', usdPerSecond: 0.1 },
  full: { id: 'fal-ai/veo3.1/image-to-video', usdPerSecond: 0.2 },
}

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const pairs = (args.find((a) => a.includes('=')) ?? '').split(',').filter(Boolean)
const n = Number(flag('n', '1'))
const seconds = flag('seconds', '6')
const model = MODELS[flag('model', 'fast')]
if (!model) throw new Error('--model must be fast or full')
if (!pairs.length) throw new Error('Name the stills: chapter=file.png,chapter=file.png')
if (!process.env.FAL_KEY) {
  console.error('FAL_KEY is missing: add it to apps/web/.env.local and run with --env-file=.env.local')
  process.exit(1)
}
fal.config({ credentials: process.env.FAL_KEY })

let spent = 0
await Promise.all(
  pairs.map(async (pair) => {
    const [id, file] = pair.split('=')
    const image = new Blob([readFileSync(join(OUT, file))], { type: 'image/png' })
    const imageUrl = await fal.storage.upload(image)
    const prompt = motionPrompt(id)
    await Promise.all(
      Array.from({ length: n }, async (_, k) => {
        const seed = 21 + k
        const { data, requestId } = await fal.subscribe(model.id, {
          input: {
            prompt,
            negative_prompt: NEGATIVE,
            image_url: imageUrl,
            aspect_ratio: '16:9',
            duration: `${seconds}s`,
            resolution: '1080p',
            generate_audio: false,
            seed,
          },
          logs: false,
        })
        const url = data.video?.url
        if (!url) throw new Error(`${id}: no video in the answer`)
        const out = `${id}-clip-${seed}.mp4`
        const bytes = Buffer.from(await (await fetch(url)).arrayBuffer())
        writeFileSync(join(OUT, out), bytes)
        const usd = model.usdPerSecond * Number(seconds)
        spent += usd
        appendFileSync(
          join(OUT, 'log.jsonl'),
          `${JSON.stringify({ at: new Date().toISOString(), file: out, id, kind: 'clip', from: file, model: model.id, seed, requestId, usd, prompt })}\n`,
        )
        console.log('saved', out, `${Math.round(bytes.length / 1024)} KB`)
      }),
    )
  }),
)
console.log(`clips: ~$${spent.toFixed(2)}`)
