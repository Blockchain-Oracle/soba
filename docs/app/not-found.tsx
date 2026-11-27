import { HomeLayout } from 'fumadocs-ui/layouts/home'
import Link from 'next/link'
import { homeOptions } from '@/lib/layout.shared'
import { DOCS } from '@/lib/site'

/** A missing page (exported as 404.html, which nginx serves for anything it can't find), said on the lens. */
export default function NotFound() {
  return (
    <HomeLayout {...homeOptions()}>
      <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-24 text-center">
        <div
          className="w-full max-w-md rounded-[18px] bg-lens-ground p-6 text-left font-lens text-lens lens-glow"
          style={{ boxShadow: 'var(--lens-glow)' }}
        >
          <div className="flex justify-between text-[15px] opacity-80">
            <span>Docs · 404</span>
            <span>now</span>
          </div>
          <div className="mt-5 text-[26px] leading-tight">Nothing on this page.</div>
          <div className="mt-2 text-[16px] opacity-80">It moved, or it never existed.</div>
          <div className="mt-8 text-[14px] opacity-70">Tap: open the guide · Double-tap: back</div>
        </div>
        <Link
          href={DOCS.start}
          className="accent-fill inline-flex h-11 items-center rounded-full px-5 text-[14px] font-semibold"
        >
          Open the guide
        </Link>
      </main>
    </HomeLayout>
  )
}
