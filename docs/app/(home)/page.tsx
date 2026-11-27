import { ArrowRight, Blocks, BookOpen, Glasses, LayoutGrid, Mic, ShieldCheck, Zap } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SystemFigure } from '@/components/figures/system-figure'
import { LensReel } from '@/components/home/lens-reel'
import { LogoCloud } from '@/components/logo-cloud'
import { SERVICES } from '@/lib/brands'
import { DOCS, SITE } from '@/lib/site'

/*
 * The docs' front page sells the whole product: the lens playing real frames, every app it reads, the glance →
 * act → know story on the lens, a bento of real website captures, and the system figure.
 */

const STORY = [
  {
    n: 1,
    title: 'Glance',
    line: 'Every app, today’s P/L, riskiest first.',
    src: '/lens/overview.png',
    alt: 'Home on the lens: four apps with values and today +12.4K',
    href: '/docs/glasses/home',
  },
  {
    n: 2,
    title: 'Act',
    line: 'Say it or tap it. It comes back as a read-back.',
    src: '/lens/review-close.png',
    alt: 'Read-back: close 50% of ETH short, not sent, Tap: send',
    href: '/docs/glasses/read-back',
  },
  {
    n: 3,
    title: 'Know',
    line: 'Alerts that wait their turn, never over a review.',
    src: '/lens/liquidation.png',
    alt: 'Liquidation alert: ETH short 25x, 4.8% from liquidation',
    href: '/docs/glasses/alerts',
  },
]

function Kicker({ children }: { children: ReactNode }) {
  return <p className="label-mono mb-3 text-lit">{children}</p>
}

function Tile({
  title,
  line,
  href,
  src,
  alt,
  className = '',
  position = 'object-left-top',
  children,
}: {
  title: string
  line: string
  href: string
  src?: string
  alt?: string
  className?: string
  /** Which part of the capture the tile keeps. */
  position?: string
  children?: ReactNode
}) {
  return (
    <Link
      href={href}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border border-fd-border bg-surface transition-colors hover:border-fd-foreground/20 ${className}`}
    >
      <div className="flex items-start justify-between gap-4 p-5 pb-4">
        <div>
          <h3 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
          <p className="mt-1 text-[14px] leading-snug text-fd-muted-foreground">{line}</p>
        </div>
        <ArrowRight className="mt-1 size-4 shrink-0 text-fd-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
      </div>
      {src ? (
        <div className="relative mt-auto aspect-[16/9] overflow-hidden border-t border-fd-border">
          {/* biome-ignore lint/performance/noImgElement: a static export; the captures are pre-sized */}
          <img
            src={src}
            alt={alt ?? ''}
            loading="lazy"
            className={`block h-full w-full object-cover ${position}`}
          />
        </div>
      ) : null}
      {children}
    </Link>
  )
}

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-[1240px] px-5 pb-24 md:px-8">
      {/* Hero */}
      <section className="grid items-center gap-12 pt-16 pb-14 md:pt-24 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
        <div>
          <Kicker>
            {SITE.kanji} · {SITE.meaning} · docs
          </Kicker>
          <h1 className="text-[clamp(2.6rem,5.6vw,4.4rem)] leading-[1.02] font-semibold tracking-[-0.045em] text-ink">
            Eight apps.
            <br />
            One glance.
            <br />
            Riskiest first.
          </h1>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-body">
            Sōba puts Hyperliquid, Polymarket, your exchanges and your wallets on Even G2 glasses. See what
            matters, tap to act, with a read-back before any money moves.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={DOCS.start}
              className="accent-fill inline-flex h-11 items-center gap-2 rounded-full px-5 text-[14px] font-semibold"
            >
              <BookOpen className="size-4" /> Read the guide
            </Link>
            <a
              href={SITE.try}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-fd-border bg-fd-secondary px-5 text-[14px] font-medium text-ink transition-colors hover:bg-fd-accent"
            >
              Try Sōba, no sign-up
            </a>
          </div>
        </div>
        <LensReel />
      </section>

      {/* Every app */}
      <section className="border-y border-fd-border py-2">
        <LogoCloud brands={SERVICES} seconds={45} />
      </section>

      {/* The glance */}
      <section className="pt-20">
        <Kicker>On the lens</Kicker>
        <h2 className="max-w-2xl text-[clamp(1.8rem,3.4vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-ink">
          Made for a glance, not a dashboard.
        </h2>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {STORY.map((s) => (
            <Link key={s.n} href={s.href} className="group">
              <div
                className="relative overflow-hidden rounded-[16px] bg-lens-ground p-[2.4%]"
                style={{ boxShadow: 'var(--lens-glow)' }}
              >
                {/* biome-ignore lint/performance/noImgElement: a static export; the frames are pre-sized */}
                <img
                  src={s.src}
                  alt={s.alt}
                  loading="lazy"
                  className="block aspect-[2/1] w-full mix-blend-screen"
                  style={{ filter: 'drop-shadow(0 0 5px rgb(125 255 180 / 0.35))' }}
                />
                <div aria-hidden className="lens-scan pointer-events-none absolute inset-0 opacity-60" />
              </div>
              <div className="mt-4 flex items-start gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-lit font-mono text-[12px] font-semibold text-on-lit">
                  {s.n}
                </span>
                <div>
                  <h3 className="text-[17px] font-semibold text-ink">{s.title}</h3>
                  <p className="text-[14px] text-fd-muted-foreground">{s.line}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Everything else */}
      <section className="pt-24">
        <Kicker>Around the glasses</Kicker>
        <h2 className="max-w-2xl text-[clamp(1.8rem,3.4vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-ink">
          One engine behind the lens, the website and Telegram.
        </h2>
        <div className="mt-10 grid gap-5 md:grid-cols-6">
          <Tile
            className="md:col-span-4"
            title="The website"
            line="Connect apps, see every position, link your glasses."
            href="/docs/guide/website"
            src="/shots/home.webp"
            alt="Sōba's Home on the website"
          />
          <Tile
            className="md:col-span-2"
            title="Ask Sōba"
            line="The same brain as your glasses, typed or spoken."
            href="/docs/guide/ask"
            src="/shots/ask-panel.webp"
            position="object-top"
            alt="The Ask Sōba panel"
          />
          <Tile
            className="md:col-span-2"
            title="Trade perps on four apps"
            line="One ticket, a read-back, Confirm."
            href="/docs/guide/markets-and-trading"
            src="/shots/trade-btc.webp"
            alt="The BTC trade page"
          />
          <Tile
            className="md:col-span-2"
            title="Shortcuts"
            line="When X, propose Y. Never runs without your yes."
            href={DOCS.automate}
            src="/shots/automate.webp"
            alt="Automate with shortcuts"
          />
          <Tile
            className="md:col-span-2"
            title="Telegram"
            line="A home panel in pictures, alerts, calls to copy."
            href="/docs/automate/telegram"
            src="/telegram/home.webp"
            alt="The Telegram bot's Home card: worth, today, apps, open positions and calls waiting"
          />
        </div>
        <div className="mt-5 grid gap-5 md:grid-cols-3">
          {[
            {
              icon: Mic,
              title: 'Hold to talk',
              line: '“Close half my ETH” becomes a read-back.',
              href: '/docs/glasses/voice',
            },
            {
              icon: LayoutGrid,
              title: 'Eight apps',
              line: 'Perps, bets, exchanges and wallets, Real and Practice.',
              href: '/docs/apps',
            },
            {
              icon: ShieldCheck,
              title: 'Safety',
              line: 'No withdrawals. Sealed terms. A cap per order.',
              href: '/docs/guide/safety',
            },
          ].map((c) => (
            <Link
              key={c.title}
              href={c.href}
              className="group flex items-start gap-4 rounded-2xl border border-fd-border bg-surface p-5 transition-colors hover:border-fd-foreground/20"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-lit/30 bg-lit/[0.08] text-lit">
                <c.icon className="size-5" />
              </span>
              <span>
                <span className="block text-[16px] font-semibold text-ink">{c.title}</span>
                <span className="block text-[14px] text-fd-muted-foreground">{c.line}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Built */}
      <section className="pt-24">
        <Kicker>How it’s built</Kicker>
        <h2 className="max-w-2xl text-[clamp(1.8rem,3.4vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-ink">
          A thin plugin on the glasses. Every decision on the server, after yours.
        </h2>
        <SystemFigure className="mt-10" />
      </section>

      {/* Onward */}
      <section className="pt-20">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { icon: BookOpen, title: 'Guide', href: DOCS.start },
            { icon: Glasses, title: 'Glasses', href: DOCS.lens },
            { icon: LayoutGrid, title: 'Apps', href: DOCS.apps },
            { icon: Zap, title: 'Automate', href: DOCS.automate },
            { icon: Blocks, title: 'Build', href: DOCS.build },
          ].map((c) => (
            <Link
              key={c.title}
              href={c.href}
              className="flex items-center justify-between rounded-xl border border-fd-border bg-surface px-4 py-3.5 text-[15px] font-medium text-ink transition-colors hover:border-fd-foreground/20"
            >
              <span className="flex items-center gap-2.5">
                <c.icon className="size-4 text-lit" /> {c.title}
              </span>
              <ArrowRight className="size-4 text-fd-muted-foreground" />
            </Link>
          ))}
        </div>
      </section>
    </main>
  )
}
