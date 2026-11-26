'use client'

import { type AlertNotice, VENUES } from '@soba/core'
import { ArrowDownRight, ArrowUpRight, BellRing, TriangleAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import { MODE_NAME } from '@/components/app/mode-switch'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { splitSummary } from '@/lib/format'
import { cn } from '@/lib/utils'

/** How long an alert stays (Activity keeps it for good). */
const SHOWN_MS = 12_000

const TONE = {
  up: { icon: ArrowUpRight, text: 'text-up', soft: 'bg-up-soft' },
  down: { icon: ArrowDownRight, text: 'text-down', soft: 'bg-down-soft' },
  warn: { icon: TriangleAlert, text: 'text-warn', soft: 'bg-warn-soft' },
} as const

/** The coin's icon with the app's badge on it, or a bell for notices about no coin. */
function SubjectMark({ about }: { about: AlertNotice['about'] }) {
  const tone = about?.tone ? TONE[about.tone] : null
  if (!about?.symbol)
    return (
      <span
        className={cn('grid size-9 shrink-0 place-items-center rounded-full', tone?.soft ?? 'bg-control')}
        aria-hidden
      >
        <BellRing className={cn('size-4', tone?.text ?? 'text-ink')} />
      </span>
    )
  return (
    <span className="relative size-9 shrink-0" aria-hidden>
      <AssetIcon symbol={about.symbol} size="lg" />
      {about.venue ? (
        <VenueLogo
          venue={about.venue}
          size="xs"
          className="absolute -right-1 -bottom-1 rounded-full ring-2 ring-surface"
        />
      ) : null}
    </span>
  )
}

/**
 * An alert as a toast (the 21st pick "Sonner Custom Toast", bundui): the
 * coin and its app, what happened in one line, the money under it, and a
 * close button. Tapping it opens Activity.
 */
function NoticeToast({ id, alert, onOpen }: { id: string | number; alert: AlertNotice; onOpen: () => void }) {
  const about = alert.about
  const [headline, tail] = alert.summary ? splitSummary(alert.summary) : [alert.lines[0] ?? alert.title, null]
  const line = alert.summary ? tail : (alert.lines.slice(1, 3).join(' · ') ?? null)
  const tone = about?.tone ? TONE[about.tone] : null
  const ToneIcon = tone?.icon
  return (
    <div className="flex w-[min(22rem,calc(100vw-2rem))] items-start gap-3 rounded-xl bg-raised p-3.5 pr-2.5 shadow-lg ring-1 ring-hairline">
      <SubjectMark about={about} />
      <button
        type="button"
        onClick={() => {
          toast.dismiss(id)
          onOpen()
        }}
        className="min-w-0 flex-1 text-left"
      >
        <span className="flex items-center gap-1.5 text-xs text-muted-ink">
          <span className="truncate">{alert.title}</span>
          {about?.venue ? <span aria-hidden>·</span> : null}
          {about?.venue ? <span className="truncate">{VENUES[about.venue].name}</span> : null}
          {about?.mode === 'test' ? <span aria-hidden>·</span> : null}
          {about?.mode === 'test' ? <span className="shrink-0 text-practice">{MODE_NAME.test}</span> : null}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-md font-semibold text-ink">
          {ToneIcon ? <ToneIcon className={cn('size-4 shrink-0', tone.text)} aria-hidden /> : null}
          <span className="truncate">{headline}</span>
        </span>
        {line ? <span className="num mt-0.5 block truncate text-sm text-muted-ink">{line}</span> : null}
      </button>
      <button
        type="button"
        aria-label="Close"
        onClick={() => toast.dismiss(id)}
        className="-mt-1 grid size-8 shrink-0 place-items-center rounded-md text-muted-ink transition-colors hover:bg-control hover:text-ink"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}

/** Shows an alert that fired while the website is open. A newer one with the same key replaces it. */
export function showNotice(alert: AlertNotice, onOpen: () => void): void {
  toast.custom((id) => <NoticeToast id={id} alert={alert} onOpen={onOpen} />, {
    id: alert.replaces,
    duration: SHOWN_MS,
  })
}
