'use client'

import {
  Activity as ActivityIcon,
  ExternalLink,
  Glasses,
  MessageCircle,
  Mic,
  MousePointer2,
  Zap,
} from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { ActivityDto } from '@/lib/api'
import { useActivity } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { activityAppName } from '@/lib/venues'

/** How many of the latest events sit beside the glasses. */
const SHOWN = 5

/** Where an event came from, as Activity records it (`detail.from`, `detail.via`, or a shortcut's run). */
function sourceOf(item: ActivityDto): { label: string; icon: ReactNode } {
  const via = typeof item.detail.via === 'string' ? item.detail.via : null
  if (item.kind.startsWith('shortcut')) return { label: 'Shortcut', icon: <Zap className="size-3.5" /> }
  if (item.detail.from === 'telegram')
    return { label: 'Telegram', icon: <MessageCircle className="size-3.5" /> }
  // Asked out loud or typed to the glasses: the same reader, so one word for both.
  if (via === 'voice' || via === 'ask') return { label: 'Asked', icon: <Mic className="size-3.5" /> }
  if (via === 'telegram') return { label: 'Telegram', icon: <MessageCircle className="size-3.5" /> }
  if (via === 'lens' || via === 'glasses') return { label: 'Glasses', icon: <Glasses className="size-3.5" /> }
  if (via === 'web') return { label: 'Website', icon: <MousePointer2 className="size-3.5" /> }
  return { label: 'Sōba', icon: <ActivityIcon className="size-3.5" /> }
}

function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
  if (s < 45) return 'now'
  if (s < 3600) return `${Math.round(s / 60)}m`
  if (s < 86_400) return `${Math.round(s / 3600)}h`
  return `${Math.round(s / 86_400)}d`
}

/**
 * The last few things that happened, beside the glasses, wherever they came
 * from (the lens, a spoken command, Telegram, the website or a shortcut), so
 * every action visibly lands somewhere. It updates live as Activity does.
 */
export function JustHappened() {
  const activity = useActivity('all', SHOWN)
  const items = activity.data?.pages.flatMap((p) => p.activity).slice(0, SHOWN) ?? []
  return (
    <Card aria-labelledby="just-happened" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 id="just-happened" className="text-md font-medium text-ink">
          Just happened
        </h2>
        <Link href={ROUTES.activity} className="text-xs text-muted-ink hover:text-ink">
          All activity
        </Link>
      </div>
      {activity.isPending ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 rounded-md" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-ink">
          Nothing yet. Make a trade on the glasses and it shows up here.
        </p>
      ) : (
        <ul className="flex flex-col">
          {items.map((item) => {
            const source = sourceOf(item)
            const app = activityAppName(item)
            // On-chain rows carry their explorer link (Activity adds it); exchanges have none.
            const proof =
              typeof item.detail.url === 'string' && item.detail.url.startsWith('https://')
                ? item.detail.url
                : null
            return (
              <li
                key={item.id}
                className="flex items-center gap-2.5 border-b border-hairline py-2 last:border-b-0"
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-control text-muted-ink [&>svg]:size-3.5">
                  {source.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{item.summary.split(' · ')[0]}</span>
                  <span className="block truncate text-2xs text-muted-ink">
                    {source.label}
                    {app ? ` · ${app}` : ''}
                  </span>
                </span>
                {proof && (
                  <a
                    href={proof}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="On the explorer (opens in a new tab)"
                    title="On the explorer"
                    className="shrink-0 rounded-md p-1 text-muted-ink hover:bg-control hover:text-ink"
                  >
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                )}
                <span className="num shrink-0 text-2xs text-faint">{ago(item.createdAt)}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
