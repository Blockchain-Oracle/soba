import Image from 'next/image'
import { EvenMark } from '@/components/brand/even-mark'

/** Sōba as its row looks in the Even app's Even Hub tab: icon, name, maker, Install (or Beta). */
export function EvenHubListing({ listed }: { listed: boolean }) {
  return (
    <div className="rounded-xl border border-hairline bg-sunken p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-ink">
        <EvenMark className="h-2.5 w-3 text-muted-ink" /> Even Hub
      </p>
      <div className="mt-3 flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-black ring-1 ring-white/10">
          <Image
            src="/store/icon.png"
            priority
            alt=""
            width={24}
            height={24}
            unoptimized
            className="[image-rendering:pixelated]"
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">Soba</p>
          <p className="truncate text-xs text-muted-ink">Blockchain Oracle · Productivity</p>
        </div>
        <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-on-accent">
          {listed ? 'Install' : 'Beta'}
        </span>
      </div>
    </div>
  )
}
