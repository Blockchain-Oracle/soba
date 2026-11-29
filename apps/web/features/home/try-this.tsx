'use client'

import { MENU } from '@soba/core'
import { Check } from 'lucide-react'
import { useGlasses } from '@/components/glasses/glasses-provider'
import { useShell } from '@/components/shell/shell-state'
import { Card } from '@/components/ui/card'
import type { ActivityDto } from '@/lib/api'
import { api } from '@/lib/api'
import { useActivity, useTelegram } from '@/lib/queries'
import { cn } from '@/lib/utils'

/** Enough recent rows to see the three steps on a fresh demo account. */
const LOOK_BACK = 40

const via = (item: ActivityDto) => (typeof item.detail.via === 'string' ? item.detail.via : null)
const done = (item: ActivityDto) => item.status !== 'failed' && item.status !== 'muted'

/**
 * A demo account says what it is, then the three things that show what Sōba is
 * for, each ticking itself from real Activity: a trade that lands on the
 * glasses, a close done from the glasses, and something said to them.
 */
export function TryThis() {
  const glasses = useGlasses()
  const { openAsk } = useShell()
  const activity = useActivity('all', LOOK_BACK)
  const items = activity.data?.pages.flatMap((p) => p.activity) ?? []
  const traded = items.some((i) => i.kind === 'open' && done(i))
  const closedOnGlasses = items.some((i) => i.kind === 'close' && via(i) === 'lens' && done(i))
  const spoke = items.some((i) => via(i) === 'voice' || via(i) === 'ask')
  const telegram = Boolean(useTelegram().data?.linked)
  const openTelegram = async () => {
    // Opened before the request so the browser doesn't block it as a pop-up.
    const tab = window.open('', '_blank')
    try {
      const { url } = await api<{ url: string }>('/api/telegram/link', { method: 'POST' })
      if (tab) tab.location.href = url
      else window.location.href = url
    } catch {
      tab?.close()
    }
  }

  const steps = [
    {
      done: traded,
      title: 'Make a trade',
      how: 'Menu → New trade on the glasses, or say “long BTC with 20 dollars”',
      act: () => glasses?.menu(MENU.newTrade),
      cta: 'New trade',
    },
    {
      done: closedOnGlasses,
      title: 'Close it from the glasses',
      how: 'Open the position on the lens, Tap: actions, then Close',
      act: () => glasses?.menu(MENU.home),
      cta: 'Home on the lens',
    },
    {
      done: spoke,
      title: 'Talk to your glasses',
      how: 'Hold Talk (or Space) and ask “how am I doing today?”',
      act: () => openAsk(),
      cta: 'Type instead',
    },
    {
      done: telegram,
      title: 'Link Telegram, then forward a trade call',
      how: 'Alerts and receipts arrive there; a forwarded call is read and copied after the same read-back',
      act: () => void openTelegram(),
      cta: 'Open Telegram',
    },
  ]

  return (
    <Card aria-labelledby="try-this" className="flex flex-col gap-3">
      <div>
        <h2 id="try-this" className="text-md font-medium text-ink">
          A demo account, set up for you
        </h2>
        <p className="mt-0.5 text-sm text-muted-ink">Nothing to connect. Nothing real moves. Try these:</p>
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((step, i) => (
          <li key={step.title} className="flex items-start gap-3 rounded-lg bg-raised px-3 py-2.5">
            <span
              className={cn(
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-2xs font-medium',
                step.done ? 'bg-up/20 text-up' : 'bg-control text-muted-ink',
              )}
            >
              {step.done ? <Check className="size-3" aria-label="Done" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn('block text-sm', step.done ? 'text-muted-ink line-through' : 'text-ink')}>
                {step.title}
              </span>
              <span className="block text-xs text-muted-ink">{step.how}</span>
            </span>
            {!step.done && (
              <button
                type="button"
                onClick={step.act}
                className="shrink-0 rounded-md px-2 py-1 text-xs text-ink ring-1 ring-hairline ring-inset hover:bg-control"
              >
                {step.cta}
              </button>
            )}
          </li>
        ))}
      </ol>
    </Card>
  )
}
