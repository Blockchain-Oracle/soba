import { ArrowUpRight, Play } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { DemoFeedProvider } from '@/components/landing/demo-feed'
import { SiteHeader } from '@/components/landing/site-header'
import { SiteFooter } from '@/components/site-footer'
import { buttonClasses } from '@/components/ui/button'
import { DOCS_URL } from '@/lib/config'
import {
  clock,
  type Film,
  JOURNEY,
  PUBLISHED,
  shortHash,
  TESTNET_ACCOUNT,
  TESTNET_FILLS,
  testnetAddressUrl,
  testnetTxUrl,
} from '@/lib/demo'
import { loadDemo } from '@/lib/demo-data'
import { ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'

const DESCRIPTION =
  'Watch Sōba on Even G2: an alert, a read-back, one tap. Then open every Hyperliquid Testnet transaction the walk made.'

export const metadata: Metadata = {
  title: 'Demo',
  description: DESCRIPTION,
  alternates: { canonical: '/demo' },
  openGraph: {
    title: 'Sōba · the demo',
    description: DESCRIPTION,
    url: '/demo',
    images: [{ url: '/demo/cover.png', width: 2560, height: 1440, alt: 'Watch Sōba on Even G2' }],
  },
}

/** The ticker in the header reads the landing's live feed. */
export const revalidate = 30

const seconds = (length: string) => {
  const [m = 0, s = 0] = length.split(':').map(Number)
  return m * 60 + s
}
const filmHref = (film: Film, at?: number) =>
  `/demo?film=${film.key}${at === undefined ? '' : `&t=${at}`}#watch`

/**
 * /demo: the walkthrough, played from YouTube's no-cookie player once it is
 * published (chapters are links, so a moment can be shared), the lens frames
 * from the simulator walks, and every Hyperliquid Testnet transaction they made.
 */
export default async function DemoPage({
  searchParams,
}: {
  searchParams: Promise<{ film?: string; t?: string }>
}) {
  const [asked, initial] = await Promise.all([searchParams, loadDemo()])
  const film = PUBLISHED.find((f) => f.key === asked.film) ?? PUBLISHED[0]
  const t = Number(asked.t)
  const start = film && Number.isInteger(t) && t > 0 && t < seconds(film.length) ? t : null

  return (
    <DemoFeedProvider initial={initial}>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="stage outline-none">
        <section className="mx-auto w-full max-w-[1180px] px-5 pt-32 md:px-10 md:pt-40">
          <p className="font-mono text-sm text-on-stage-dim">/ The demo</p>
          <div className="mt-5 grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-end lg:gap-12">
            <h1 className="text-balance text-[clamp(40px,6vw,72px)] font-semibold leading-[1.02] tracking-[-0.035em]">
              Your trading day, on the lens.
            </h1>
            <div className="flex flex-col gap-5 lg:pb-2">
              <p className="max-w-[44ch] text-lg leading-relaxed text-on-stage-dim">
                Recorded in the Even Hub simulator on practice accounts. Every Hyperliquid Testnet transaction
                is linked below.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <Link href={ROUTES.try} className={buttonClasses('primary', 'lg', 'rounded-full px-5')}>
                  Try free
                </Link>
                <a
                  href={`${DOCS_URL}/docs/build/judges`}
                  className="inline-flex h-12 items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-5 font-medium transition-colors hover:bg-white/10"
                >
                  Judges’ guide <ArrowUpRight className="size-4" aria-hidden />
                </a>
                <Link
                  href={ROUTES.app}
                  className="inline-flex h-12 items-center rounded-full border border-white/12 bg-white/5 px-5 font-medium transition-colors hover:bg-white/10"
                >
                  Open the app
                </Link>
              </div>
            </div>
          </div>

          <div
            id="watch"
            className="relative isolate mt-10 scroll-mt-24 overflow-hidden rounded-[2rem] border border-white/8 bg-[#050807] p-3 sm:p-5"
          >
            <div
              aria-hidden
              className="absolute -bottom-48 left-1/2 -z-10 h-96 w-[130%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(125_255_180/0.22),transparent)] blur-2xl"
            />
            {film ? (
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6">
                <figure className="flex min-w-0 flex-col gap-3">
                  {/* YouTube refuses an embed that arrives without a referrer; the site sends its origin. */}
                  <iframe
                    key={`${film.key}-${start ?? 'top'}`}
                    className="aspect-video w-full rounded-[1.25rem] bg-black"
                    src={`https://www.youtube-nocookie.com/embed/${film.videoId}?rel=0${start === null ? '' : `&start=${start}&autoplay=1`}`}
                    title={`Sōba: ${film.title}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                  <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-sm text-on-stage-dim">
                    <span>{film.blurb}</span>
                    <a
                      href={`https://youtu.be/${film.videoId}`}
                      className="inline-flex items-center gap-1 hover:text-on-stage"
                    >
                      Watch on YouTube <ArrowUpRight className="size-3.5" aria-hidden />
                    </a>
                  </figcaption>
                </figure>
                <nav aria-label="Chapters" className="flex flex-col gap-1">
                  {film.chapters.map((c) => (
                    <Link
                      key={c.at}
                      href={filmHref(film, c.at)}
                      scroll={false}
                      className="flex items-baseline gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/6"
                    >
                      <span className="font-mono text-xs text-on-stage-dim tabular-nums">{clock(c.at)}</span>
                      <span className="text-[0.9375rem]">{c.title}</span>
                    </Link>
                  ))}
                </nav>
              </div>
            ) : (
              <figure className="flex flex-col gap-3">
                <div className="relative overflow-hidden rounded-[1.25rem]">
                  <Image
                    src="/demo/cover.png"
                    alt="A liquidation warning on the G2 lens: ETH short 25x, 4.8% from liquidation, with Done selected first."
                    width={2560}
                    height={1440}
                    className="h-auto w-full"
                    priority
                  />
                  <span className="absolute top-4 left-4 inline-flex items-center gap-2 rounded-full bg-black/70 px-3.5 py-1.5 text-sm text-on-stage">
                    <Play className="size-3.5" aria-hidden /> The walkthrough is being recorded
                  </span>
                </div>
                <figcaption className="px-1 text-sm text-on-stage-dim">
                  The three-minute film plays here once it is on YouTube. The frames below are from the same
                  simulator, on a Bybit Demo account.
                </figcaption>
              </figure>
            )}
          </div>
        </section>

        <section aria-labelledby="demo-lens" className="mx-auto w-full max-w-[1180px] px-5 pt-24 md:px-10">
          <p className="font-mono text-sm text-on-stage-dim">01 / On the lens</p>
          <h2 id="demo-lens" className="mt-3 text-heading-lg">
            A trade, a limit and a cancel, three taps each.
          </h2>
          <p className="mt-3 max-w-[60ch] text-on-stage-dim">
            Bybit Demo, practice money, 27 November 2026. Each frame is the 576 × 288 lens exactly as the Even
            Hub simulator drew it.
          </p>
          <ol className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {JOURNEY.map((frame, i) => (
              <li key={frame.src} className="flex flex-col gap-3">
                <div className="overflow-hidden rounded-2xl border border-white/8 bg-black p-1.5 shadow-[0_18px_60px_rgb(125_255_180/0.12)]">
                  <Image src={frame.src} alt={frame.alt} width={576} height={288} className="h-auto w-full" />
                </div>
                <p className="flex items-baseline gap-3">
                  <span className="font-mono text-xs text-on-stage-dim tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="font-medium">{frame.title}</span>
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="demo-chain" className="mx-auto w-full max-w-[1180px] px-5 pt-24 md:px-10">
          <p className="font-mono text-sm text-on-stage-dim">02 / On Hyperliquid Testnet</p>
          <h2 id="demo-chain" className="mt-3 text-heading-lg">
            Every fill, open it yourself.
          </h2>
          <p className="mt-3 max-w-[64ch] text-on-stage-dim">
            Sent through Sōba’s own trade path: a BTC long with its stop and target, both moved, an ETH short,
            two limits resting and cancelled, leverage 5x to 3x, half closed, then all closed. The orders that
            didn’t fill are on the account page.
          </p>
          <a
            href={testnetAddressUrl(TESTNET_ACCOUNT)}
            className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-4 py-2 font-mono text-sm transition-colors hover:bg-white/10"
          >
            {shortHash(TESTNET_ACCOUNT)} on the Testnet explorer{' '}
            <ArrowUpRight className="size-4" aria-hidden />
          </a>
          <ul className="mt-6 divide-y divide-white/8 overflow-hidden rounded-2xl border border-white/8">
            {TESTNET_FILLS.map((fill) => (
              <li key={fill.hash}>
                <a
                  href={testnetTxUrl(fill.hash)}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 transition-colors hover:bg-white/5"
                >
                  <span className="w-14 font-mono text-sm text-on-stage-dim tabular-nums">{fill.at}</span>
                  <span className="min-w-0 flex-1">{fill.what}</span>
                  <span className="inline-flex items-center gap-1 font-mono text-sm text-on-stage-dim">
                    {shortHash(fill.hash)} <ArrowUpRight className="size-3.5" aria-hidden />
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-on-stage-dim">27 November 2026, UTC.</p>
        </section>

        <section
          aria-labelledby="demo-yours"
          className="mx-auto w-full max-w-[1180px] px-5 pt-24 pb-28 md:px-10"
        >
          <p className="font-mono text-sm text-on-stage-dim">03 / Your turn</p>
          <h2 id="demo-yours" className="mt-3 text-heading-lg">
            Try it with nothing to set up.
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              {
                href: ROUTES.try,
                kicker: 'On the website',
                title: 'Try free',
                body: 'Practice accounts Sōba lends you: send a trade through the same read-back as the lens.',
              },
              {
                href: `${DOCS_URL}/docs/build/run-locally`,
                kicker: 'On your glasses or the simulator',
                title: 'Run the plugin',
                body: 'The Even Hub plugin and the simulator, from a fresh clone, in a few commands.',
              },
              {
                href: 'https://t.me/soba1_bot',
                kicker: 'In Telegram',
                title: '@soba1_bot',
                body: 'Ask “how much can I trade on Bybit?”, or forward a trade call to copy.',
              },
            ].map((card) => (
              <a
                key={card.title}
                href={card.href}
                className={cn(
                  'group flex flex-col gap-2 rounded-2xl border border-white/8 bg-white/[0.03] p-6 transition-colors hover:bg-white/[0.06]',
                )}
              >
                <span className="text-sm text-on-stage-dim">{card.kicker}</span>
                <span className="flex items-center gap-1.5 text-lg font-semibold">
                  {card.title}
                  <ArrowUpRight
                    className="size-4 text-on-stage-dim transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>
                <span className="text-sm leading-relaxed text-on-stage-dim">{card.body}</span>
              </a>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </DemoFeedProvider>
  )
}
