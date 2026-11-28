import type { GlassView } from '@soba/core'
import { ArrowRight } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { BetaButton } from '@/components/get/beta-form'
import { EvenAppQR } from '@/components/get/even-app-qr'
import { EvenHubBadge } from '@/components/get/even-hub-badge'
import { EvenHubListing } from '@/components/get/even-hub-listing'
import { StoreGallery } from '@/components/get/store-gallery'
import { EvenAppStoreLinks } from '@/components/get/store-links'
import { SiteHeader } from '@/components/landing/site-header'
import { Lens } from '@/components/lens/lens'
import { SiteFooter } from '@/components/site-footer'
import { buttonClasses } from '@/components/ui/button'
import { evenHubListed } from '@/lib/even-hub'
import { ROUTES } from '@/lib/routes'

const DESCRIPTION = 'Sōba on Even G2: the Even Realities app, Sōba from Even Hub, one code to link.'

export const metadata: Metadata = {
  title: 'Get Sōba on your G2',
  description: DESCRIPTION,
  alternates: { canonical: '/get' },
  openGraph: { title: 'Get Sōba on your G2', description: DESCRIPTION, url: '/get' },
}

/** Even Hub is asked again at most this often whether Sōba is listed. */
export const revalidate = 600

/** The lens the first time Sōba opens: its code, waiting. */
const CODE_SCREEN: GlassView = {
  headerLeft: 'Soba',
  headerRight: '',
  body: [
    { text: 'Link · usesoba.xyz/link · K7PM 4XRD', tone: 'bright' },
    { text: 'Try · tap · practice, no sign-up', tone: 'normal' },
    { text: 'A new code every 10 min', tone: 'dim' },
  ],
  hint: 'Tap: try · Double-tap: exit',
  freshness: 'live',
}

/**
 * Getting Sōba onto a G2 (Perplexity's app card + Amie's dark QR panels):
 * the app card with the Even Hub badge beside the store's own screenshots,
 * then the three steps as panels, each carrying the thing you act on.
 */
export default async function GetPage() {
  const listed = await evenHubListed()
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="stage outline-none">
        <section className="mx-auto grid w-full max-w-[1180px] gap-10 px-5 pt-32 pb-16 md:px-10 md:pt-40 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:gap-16">
          <div className="flex flex-col gap-7">
            <h1 className="text-balance text-[clamp(38px,5.4vw,64px)] font-semibold leading-[1.02] tracking-[-0.035em]">
              Sōba, on your G2.
            </h1>

            <div className="flex items-center gap-4">
              <span className="flex size-16 shrink-0 items-center justify-center rounded-[18px] border border-white/10 bg-black shadow-[0_12px_32px_-12px_rgba(0,0,0,0.9)]">
                <Image
                  src="/store/icon.png"
                  priority
                  alt=""
                  width={36}
                  height={36}
                  unoptimized
                  className="[image-rendering:pixelated]"
                />
              </span>
              <div className="min-w-0">
                <p className="text-lg font-semibold text-on-stage">Soba</p>
                <p className="text-sm text-on-stage-dim">Your trading apps at a glance. Act with a tap.</p>
                <p className="mt-1 text-xs text-on-stage-dim/80">Blockchain Oracle · Productivity · Free</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <EvenHubBadge listed={listed} />
              {!listed && <BetaButton />}
            </div>
            <p className="text-sm text-on-stage-dim">
              {listed
                ? 'Live on Even Hub, in the Even Realities app.'
                : 'In Even’s store review now. The Beta is the same app, today.'}
            </p>
          </div>

          <StoreGallery />
        </section>

        <section aria-label="Three steps" className="mx-auto w-full max-w-[1180px] px-5 pb-24 md:px-10">
          <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Panel n={1} title="Get the Even Realities app" note="Your G2’s app. Pair your glasses in it.">
              <div className="flex items-center gap-4">
                <EvenAppQR className="w-28 shrink-0" />
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium text-on-stage">Scan to download</p>
                  <p className="text-xs text-on-stage-dim">
                    Not “Even G1”: that one is for the older glasses.
                  </p>
                </div>
              </div>
              <EvenAppStoreLinks />
            </Panel>

            <Panel
              n={2}
              title="Add Sōba"
              note={
                listed
                  ? 'In the Even app: Even Hub → Soba → Install.'
                  : 'Get the Beta, accept Even’s email, then install from your Even Hub profile.'
              }
            >
              <EvenHubListing listed={listed} />
              <div className="flex flex-wrap items-center gap-3">
                <EvenHubBadge listed={listed} size="sm" />
                {!listed && <BetaButton className="h-10" />}
              </div>
            </Panel>

            <Panel n={3} title="Link it once" note="Open Sōba on your glasses and type the code it shows.">
              <div className="lens-glass overflow-hidden rounded-xl p-2">
                <Lens view={CODE_SCREEN} bare />
              </div>
              <Link
                href={ROUTES.link}
                className={buttonClasses('primary', 'md', 'rounded-full px-5 self-start')}
              >
                Link your glasses
              </Link>
            </Panel>
          </ol>

          <Link
            href={ROUTES.try}
            className="mt-8 inline-flex items-center gap-1.5 text-sm text-on-stage-dim transition-colors hover:text-on-stage"
          >
            No glasses yet? Try Sōba in your browser <ArrowRight className="size-4" aria-hidden />
          </Link>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}

function Panel({
  n,
  title,
  note,
  children,
}: {
  n: number
  title: string
  note: string
  children: ReactNode
}) {
  return (
    <li className="flex min-w-0 flex-col gap-5 rounded-[1.5rem] border border-hairline bg-surface p-6 shadow-[var(--soba-shadow-sm)]">
      <div>
        <p className="font-mono text-xs text-status">0{n}</p>
        <h2 className="mt-2 text-lg font-semibold text-on-stage">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-on-stage-dim">{note}</p>
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </li>
  )
}
