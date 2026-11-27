import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'
import { OG, SITE } from './site'

/*
 * Link previews in Sōba's look: the render's black falling into the fog, pale ink in Geist, the lit-lens mark,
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

/** The mark: a tiny lit lens, three green lines on black glass. */
function Mark({ width }: { width: number }) {
  const k = width / 32
  return (
    <div
      style={{
        width,
        height: width / 2,
        borderRadius: 4 * k,
        background: '#010604',
        border: `${Math.max(1, k * 0.6)}px solid rgba(125,255,180,0.35)`,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 1.4 * k,
        paddingLeft: 5 * k,
      }}
    >
      {[15, 10, 6].map((w, i) => (
        <div
          key={w}
          style={{ width: w * k, height: 1.8 * k, borderRadius: k, background: LENS, opacity: 1 - i * 0.3 }}
        />
      ))}
    </div>
  )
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
        <Mark width={64} />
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
