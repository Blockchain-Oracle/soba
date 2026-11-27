'use client'

import Image from 'next/image'
import { useMemo, useState, useSyncExternalStore } from 'react'
import { LogoMark } from '@/components/brand/logo'
import { ChapterPlayer } from '@/components/ui/chapter-player'
import { JOURNEY } from '@/lib/demo'

/** The walk's key frames as chapters: each is a moment of the trade, five seconds on screen. */
const CHAPTERS = [
  { label: 'New trade', frame: 0 },
  { label: 'Read-back', frame: 1 },
  { label: 'Sent', frame: 2 },
  { label: 'A limit', frame: 3 },
  { label: 'Its receipt', frame: 5 },
  { label: 'Cancelled', frame: 7 },
] as const
const STEP_S = 5

/** The lens's light, from black glass up to its green, for the player's stage. */
const STAGE = ['#010604', '#03110b', '#0a2a1c', '#1d6b47', '#7dffb4']
const EDGE = [
  '#7dffb4',
  '#2ad18a',
  '#1a8f5e',
  '#0f5c3d',
  '#7dffb4',
  '#c9ffe2',
  '#e3f1e9',
  '#ffffff',
  '#e3f1e9',
  '#c9ffe2',
  '#7dffb4',
  '#2ad18a',
]

/** Phones: six named tabs don't fit, so the tabs are numbered and the name sits under the player. */
const PHONE = '(max-width: 639px)'
const onPhoneChange = (change: () => void) => {
  const query = window.matchMedia(PHONE)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}
const usePhone = () =>
  useSyncExternalStore(
    onPhoneChange,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )

/**
 * The walk on Bybit Demo, played on the lens itself (Chapter Player by Louis
 * Studios, recoloured to the lens): each chapter is one real frame the Even Hub
 * simulator drew, and the tabs jump between them.
 */
export function LensWalk() {
  const [chapter, setChapter] = useState(0)
  const phone = usePhone()
  const chapters = useMemo(
    () => CHAPTERS.map((c, i) => ({ label: phone ? String(i + 1) : c.label, start: i * STEP_S })),
    [phone],
  )
  const frame = JOURNEY[CHAPTERS[chapter]?.frame ?? 0]
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-5 sm:mx-0 sm:overflow-hidden sm:rounded-2xl">
        <ChapterPlayer
          chapters={chapters}
          duration={CHAPTERS.length * STEP_S}
          onChapterChange={(i) => setChapter(i)}
          background={STAGE}
          backgroundRight="#0f3a26"
          accent="#7dffb4"
          accentLine="#e3f1e9"
          edgeColors={EDGE}
          tab="#0d1a15"
          tabText="#cfe3d8"
          tabActive="#7dffb4"
          tabActiveText="#03110b"
          tick="rgba(227, 241, 233, 0.28)"
          brand="Sōba · Even Hub simulator"
          brandColor="rgba(227, 241, 233, 0.6)"
          brandMark={<LogoMark className="h-full w-auto" />}
          watermark={false}
          font="var(--font-geist), ui-sans-serif, system-ui, sans-serif"
          ariaLabel="The lens, chapter by chapter: a trade, a limit and a cancel on Bybit Demo"
        >
          <div className="flex size-full items-center justify-center bg-black">
            {frame ? (
              <Image
                key={frame.src}
                src={frame.src}
                alt={frame.alt}
                width={576}
                height={288}
                className="h-auto w-[86%] animate-in fade-in duration-500 [filter:drop-shadow(0_0_6px_rgb(125_255_180/0.35))]"
                priority
              />
            ) : null}
          </div>
        </ChapterPlayer>
      </div>
      <p className="text-center text-sm text-on-stage-dim sm:hidden">
        <span className="font-mono text-lens">{chapter + 1}</span> · {CHAPTERS[chapter]?.label}
      </p>
    </div>
  )
}
