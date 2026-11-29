import { ArrowUpRight } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { GithubMark } from '@/components/brand/github-mark'
import { TestnetFills } from '@/components/demo/testnet-fills'
import { DemoFeedProvider } from '@/components/landing/demo-feed'
import { SiteHeader } from '@/components/landing/site-header'
import { SiteFooter } from '@/components/site-footer'
import { buttonClasses } from '@/components/ui/button'
import { DOCS_URL, GITHUB_URL, TELEGRAM_BOT_URL } from '@/lib/config'
import { clock, type Film, PUBLISHED } from '@/lib/demo'
import { loadDemo } from '@/lib/demo-data'
import { ROUTES } from '@/lib/routes'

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

const outline =
  'inline-flex h-12 items-center gap-1.5 rounded-full border border-rule bg-control px-5 font-medium transition-colors hover:bg-control-hover'

/**
 * /demo: the walkthrough film (YouTube's no-cookie player, chapters as links),
 * its cover marked "Coming soon" until it is published, then every Hyperliquid
 * Testnet fill, each opening its transaction.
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
                The walkthrough on the lens, then every Hyperliquid Testnet trade Sōba sent, each linked to
                its transaction.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <Link href={ROUTES.try} className={buttonClasses('primary', 'lg', 'rounded-full px-5')}>
                  Try free
                </Link>
                <a href={`${DOCS_URL}/docs/build/judges`} className={outline}>
                  Judges’ guide <ArrowUpRight className="size-4" aria-hidden />
                </a>
                <a href={GITHUB_URL} className={outline}>
                  <GithubMark className="size-4" /> Code
                </a>
              </div>
            </div>
          </div>

          <div id="watch" className="mt-12 scroll-mt-24">
            {film ? (
              <div
                data-theme="dark"
                className="grid gap-5 rounded-[2rem] border border-white/8 bg-[#050807] p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6"
              >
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
                <nav aria-label="Chapters" className="flex flex-col">
                  <span className="px-2 pb-2 font-mono text-[11px] tracking-[0.08em] text-on-stage-dim uppercase">
                    Chapters · {film.length}
                  </span>
                  {film.chapters.map((c) => (
                    <Link
                      key={c.at}
                      href={filmHref(film, c.at)}
                      scroll={false}
                      replace
                      className="flex items-baseline gap-3 rounded-xl px-2 py-2 text-on-stage transition-colors hover:bg-white/6"
                    >
                      <span className="w-11 shrink-0 font-mono text-xs text-lens tabular-nums">
                        {clock(c.at)}
                      </span>
                      <span className="text-[0.9375rem]">{c.title}</span>
                    </Link>
                  ))}
                </nav>
              </div>
            ) : (
              <figure
                data-theme="dark"
                className="relative overflow-hidden rounded-2xl border border-white/8 bg-black"
              >
                <Image
                  src="/demo/cover.png"
                  alt="Watch Sōba on Even G2: a liquidation warning on the lens, with a play button."
                  width={2560}
                  height={1440}
                  className="h-auto w-full"
                  priority
                />
                <figcaption className="absolute top-3 left-3 rounded-full bg-black/70 px-3 py-1 text-xs font-medium backdrop-blur sm:top-6 sm:left-6 sm:px-3.5 sm:py-1.5 sm:text-sm">
                  Demo video · coming soon
                </figcaption>
              </figure>
            )}
          </div>
        </section>

        <section aria-labelledby="demo-chain" className="mx-auto w-full max-w-[1180px] px-5 pt-24 md:px-10">
          <p className="font-mono text-sm text-on-stage-dim">01 / On Hyperliquid Testnet</p>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
            <h2 id="demo-chain" className="text-heading-lg">
              Every trade, open it yourself.
            </h2>
            <p className="max-w-[46ch] text-sm text-on-stage-dim">
              Sent through Sōba’s own trade path on a funded Testnet account. The orders that didn’t fill
              (stops, targets, limits and their cancels) are on the account page.
            </p>
          </div>
          <div className="mt-8">
            <TestnetFills />
          </div>
        </section>

        <section
          aria-labelledby="demo-yours"
          className="mx-auto w-full max-w-[1180px] px-5 pt-24 pb-28 md:px-10"
        >
          <p className="font-mono text-sm text-on-stage-dim">02 / Your turn</p>
          <h2 id="demo-yours" className="mt-3 text-heading-lg">
            Try it with nothing to set up.
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              {
                href: ROUTES.try,
                kicker: 'On the website',
                title: 'Try free',
                body: 'Demo accounts Sōba lends you: send a trade through the same read-back as the lens.',
              },
              {
                href: ROUTES.get,
                kicker: 'On your G2',
                title: 'Get Sōba',
                body: 'In the Even Realities app: from Even Hub, or the Beta while Even reviews it. Then one code.',
              },
              {
                href: TELEGRAM_BOT_URL,
                kicker: 'In Telegram',
                title: '@soba1_bot',
                body: 'Ask “how much can I trade on Bybit?”, or forward a trade call to copy.',
              },
            ].map((card) => (
              <a
                key={card.title}
                href={card.href}
                className="group flex flex-col gap-2 rounded-2xl border border-hairline bg-surface p-6 shadow-[var(--soba-shadow-sm)] transition-colors hover:bg-raised"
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
