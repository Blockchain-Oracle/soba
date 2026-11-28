import Image from 'next/image'
import Link from 'next/link'
import { BetaButton } from '@/components/get/beta-form'
import { EvenAppQR } from '@/components/get/even-app-qr'
import { EvenHubBadge } from '@/components/get/even-hub-badge'
import { ROUTES } from '@/lib/routes'
import { STORE_SCREENS } from '@/lib/store-screens'

/**
 * "Get it" on the landing: Sōba's Even Hub badge (or the Beta while Even
 * reviews it) and a QR for the Even Realities app, over its store screenshots
 * gliding past on their own.
 */
export function GetIt({ listed }: { listed: boolean }) {
  const strip = [...STORE_SCREENS, ...STORE_SCREENS]
  return (
    <section
      id="get"
      aria-labelledby="get-title"
      className="stage scroll-mt-24 overflow-hidden py-24 sm:py-28"
    >
      <div className="mx-auto flex max-w-[1180px] flex-col gap-8 px-5 md:flex-row md:items-end md:justify-between md:px-10">
        <div className="flex flex-col gap-5">
          <h2 id="get-title" className="text-heading text-on-stage">
            On your G2 in a minute.
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <EvenHubBadge listed={listed} />
            {!listed && <BetaButton />}
          </div>
          <Link
            href={ROUTES.get}
            className="text-sm text-on-stage-dim underline-offset-4 hover:text-on-stage hover:underline"
          >
            The three steps, from the Even Realities app to your first glance
          </Link>
        </div>
        <div className="flex items-center gap-4">
          <EvenAppQR className="w-24" />
          <p className="max-w-[16ch] text-sm text-on-stage-dim">Scan for the Even Realities app</p>
        </div>
      </div>

      <div
        className="mt-12 [mask-image:linear-gradient(90deg,transparent,black_8%,black_92%,transparent)]"
        aria-hidden
      >
        <div className="store-marquee flex w-max gap-4">
          {strip.map((s, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: the strip repeats the same screens twice for the loop
              key={i}
              className="relative aspect-[2/1] w-[min(72vw,420px)] shrink-0 rounded-2xl border border-white/8 bg-[#020403] p-4"
            >
              <div className="relative size-full">
                <Image
                  src={s.src}
                  alt=""
                  fill
                  sizes="420px"
                  className="object-contain [filter:drop-shadow(0_0_8px_rgb(125_255_180_/_0.3))]"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
