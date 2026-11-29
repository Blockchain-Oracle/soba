import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'
import { OG, SITE } from './site'

/*
 * Link previews in Sōba's look: the render's black falling into the fog, pale ink in Geist, the 相 mark,
 * a mono "/ SECTION" kicker and one line of lens green. Drawn once at build; fonts read from disk
 * (assets/fonts) so the Docker build needs no network for them.
 */

const INK = '#f2f3f6'
const MUTED = '#a2a5aa'
const LENS = '#7dffb4'

const font = (file: string) => readFile(join(process.cwd(), 'assets/fonts', file))
const fontsOnce = Promise.all([
  font('Geist-SemiBold.ttf'),
  font('Geist-Medium.ttf'),
  font('GeistMono-Medium.ttf'),
])

async function fonts() {
  const [semibold, medium, mono] = await fontsOnce
  return [
    { name: 'Geist', data: semibold, weight: 600 as const, style: 'normal' as const },
    { name: 'Geist', data: medium, weight: 500 as const, style: 'normal' as const },
    { name: 'Geist Mono', data: mono, weight: 500 as const, style: 'normal' as const },
  ]
}

/** The mark: 相 (from 相場, the market price) in deep ink on a pale mint tile, as the app draws it. */
const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#e3f1e9"/><g fill="none" stroke="#1c2523" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 22.5H28.5"/><path d="M19 11V53"/><path d="M18.5 24.5C16.5 31 13.5 36.5 9.5 41"/><path d="M19.5 26.5C22.5 29.5 25.5 32.5 28 35.5"/><path d="M38 13H52A2.5 2.5 0 0 1 54.5 15.5V48.5A2.5 2.5 0 0 1 52 51H38A2.5 2.5 0 0 1 35.5 48.5V15.5A2.5 2.5 0 0 1 38 13Z"/><path d="M35.5 26H54.5"/><path d="M35.5 38.5H54.5"/></g></svg>`
const MARK_SRC = `data:image/svg+xml,${encodeURIComponent(MARK_SVG)}`

function Mark({ width }: { width: number }) {
  // biome-ignore lint/performance/noImgElement: ImageResponse draws plain elements, not next/image.
  return <img src={MARK_SRC} width={width} height={width} alt="" />
}

/** A preview card: a kicker (the section), the title, a line of description. */
export async function ogImage({
  kicker,
  title,
  description,
}: {
  kicker: string
  title: string
  description?: string
}) {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '64px 72px',
        background: 'linear-gradient(180deg, #000000 0%, #050608 45%, #0d0f12 100%)',
        color: INK,
        fontFamily: 'Geist',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <Mark width={52} />
        <div style={{ display: 'flex', fontSize: 34, fontWeight: 600, letterSpacing: -1 }}>{SITE.name}</div>
        <div
          style={{ display: 'flex', fontFamily: 'Geist Mono', fontSize: 20, color: MUTED, letterSpacing: 2 }}
        >
          / DOCS
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div
          style={{ display: 'flex', fontFamily: 'Geist Mono', fontSize: 22, color: LENS, letterSpacing: 2.5 }}
        >
          {`/ ${kicker.toUpperCase()}`}
        </div>
        <div
          style={{ display: 'flex', fontSize: 72, fontWeight: 600, letterSpacing: -2.6, lineHeight: 1.04 }}
        >
          {title}
        </div>
        {description ? (
          <div
            style={{
              display: 'flex',
              fontSize: 29,
              fontWeight: 500,
              color: MUTED,
              lineHeight: 1.3,
              maxWidth: 1000,
            }}
          >
            {description.length > 150 ? `${description.slice(0, 147)}…` : description}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: 'flex',
          height: 6,
          width: 140,
          background: LENS,
          borderRadius: 3,
          boxShadow: '0 0 24px rgba(125,255,180,0.6)',
        }}
      />
    </div>,
    { ...OG, fonts: await fonts() },
  )
}
