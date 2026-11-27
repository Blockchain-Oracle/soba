/**
 * Turns the chosen clips into the landing film's files (plan R7, Part B):
 * a seamless loop per chapter (the last second cross-fades into the first),
 * 1080p for wide screens and 720p for phones (H.264, no audio, fast start),
 * plus an AVIF poster for the first paint.
 *
 *   node scripts/film/finalize.mjs dawn=dawn-clip-21.mp4,train=train-clip-21.mp4,...
 *
 * Reads context/glass-refs/film/footage/, writes public/film/. Needs ffmpeg.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { OUT as FOOTAGE } from './bible.mjs'

const PUBLIC = new URL('../../public/film/', import.meta.url).pathname
/** Seconds the loop's seam cross-fades over. */
const SEAM = 1
const SIZES = [
  { suffix: '', height: 1080, crf: 25 },
  { suffix: '-720', height: 720, crf: 26 },
]

const pairs = (process.argv[2] ?? '').split(',').filter(Boolean)
if (!pairs.length) throw new Error('Name the clips: chapter=file.mp4,chapter=file.mp4')
mkdirSync(PUBLIC, { recursive: true })

const ffmpeg = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' })
const seconds = (file) =>
  Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      file,
    ]).toString(),
  )

for (const pair of pairs) {
  const [id, file] = pair.split('=')
  const source = join(FOOTAGE, file)
  const length = seconds(source)
  // [1 s … end] cross-faded into [0 … 1 s]: the loop's last frame is the frame before its first.
  const loop = `[0:v]split[a][b];[a]trim=start=${SEAM},setpts=PTS-STARTPTS[a1];[b]trim=end=${SEAM},setpts=PTS-STARTPTS[b1];[a1][b1]xfade=transition=fade:duration=${SEAM}:offset=${(length - SEAM * 2).toFixed(3)}`
  for (const size of SIZES) {
    const out = join(PUBLIC, `${id}${size.suffix}.mp4`)
    ffmpeg([
      '-i',
      source,
      '-filter_complex',
      `${loop},scale=-2:${size.height}:flags=lanczos,format=yuv420p[v]`,
      '-map',
      '[v]',
      '-an',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      String(size.crf),
      '-profile:v',
      'high',
      '-movflags',
      '+faststart',
      out,
    ])
    console.log(`${id}${size.suffix}.mp4`, `${Math.round(statSync(out).size / 1024)} KB`)
  }
  // The poster is the loop's first frame, so nothing jumps when the video starts.
  const png = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      join(PUBLIC, `${id}.mp4`),
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-',
    ],
    {
      maxBuffer: 64 * 1024 * 1024,
    },
  )
  for (const [suffix, width] of [
    ['', 1920],
    ['-720', 1280],
  ]) {
    const poster = join(PUBLIC, `${id}${suffix}.avif`)
    await sharp(png).resize({ width }).avif({ quality: 50, effort: 6 }).toFile(poster)
    console.log(`${id}${suffix}.avif`, `${Math.round(statSync(poster).size / 1024)} KB`)
  }
}
