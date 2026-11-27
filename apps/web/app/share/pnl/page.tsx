import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { buttonClasses } from '@/components/ui/button'
import { ROUTES } from '@/lib/routes'
import { parseShare, SHARE_PATH, shareQuery } from '@/lib/share'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const share = parseShare(await searchParams)
  if (!share) return { title: 'Sōba' }
  const title = `${share.coin} ${share.side} ${share.pct >= 0 ? '+' : ''}${share.pct.toFixed(1)}% on Sōba`
  const image = `${SHARE_PATH}/image?${shareQuery(share)}`
  return {
    title,
    description: 'Trading at a glance on Even G2 glasses.',
    openGraph: { title, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title, images: [image] },
  }
}

/** A shared P/L card: the card itself, and the way in for whoever opened the link. */
export default async function Page({ searchParams }: Props) {
  const share = parseShare(await searchParams)
  if (!share) notFound()
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col items-center justify-center gap-6 px-4 py-10">
      {/* biome-ignore lint/performance/noImgElement: the card is a generated image route, not a static asset. */}
      <img
        src={`${SHARE_PATH}/image?${shareQuery(share)}`}
        width={1200}
        height={630}
        alt={`${share.coin} ${share.side} ${share.leverage}x, ${share.pct.toFixed(1)}%`}
        className="h-auto w-full rounded-xl shadow-lg"
      />
      <div className="flex flex-wrap justify-center gap-3">
        <Link href={ROUTES.try} className={buttonClasses('primary', 'md')}>
          Try Sōba free
        </Link>
        <Link href={ROUTES.home} className={buttonClasses('secondary', 'md')}>
          What is Sōba?
        </Link>
      </div>
    </main>
  )
}
