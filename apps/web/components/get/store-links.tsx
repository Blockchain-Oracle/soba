import Image from 'next/image'
import { EVEN_APP_ANDROID_URL, EVEN_APP_IOS_URL } from '@/lib/config'
import { cn } from '@/lib/utils'

const pill =
  'inline-flex h-10 items-center gap-2 rounded-[10px] border border-white/15 bg-black px-3 text-white transition-colors hover:border-white/30'

/** The Even Realities app's two store badges, with the stores' own marks. */
export function EvenAppStoreLinks({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      <a href={EVEN_APP_IOS_URL} className={pill} aria-label="Even Realities on the App Store">
        <Image src="/logos/apple-white.svg" alt="" width={15} height={18} unoptimized />
        <span className="flex flex-col items-start leading-none">
          <span className="text-[8.5px] text-white/70">Download on the</span>
          <span className="mt-0.5 text-sm font-semibold">App Store</span>
        </span>
      </a>
      <a href={EVEN_APP_ANDROID_URL} className={pill} aria-label="Even Realities on Google Play">
        <Image src="/logos/googleplay.svg" alt="" width={16} height={18} unoptimized />
        <span className="flex flex-col items-start leading-none">
          <span className="text-[8.5px] text-white/70 uppercase">Get it on</span>
          <span className="mt-0.5 text-sm font-semibold">Google Play</span>
        </span>
      </a>
    </div>
  )
}
