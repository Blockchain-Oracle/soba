'use client'

import { Send } from 'lucide-react'
import Link from 'next/link'
import { CallsPanel, Scorecards } from '@/components/telegram/calls-panel'
import { buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { friendlyError } from '@/lib/api'
import { useTelegram } from '@/lib/queries'
import { settingsRoute } from '@/lib/routes'

/** Automate → Callers: calls you forward to Sōba in Telegram, then each source's record. */
export function Callers() {
  const telegram = useTelegram()
  if (telegram.isPending)
    return (
      <Loading label="Loading calls">
        <Skeleton className="h-48 rounded-lg" />
      </Loading>
    )
  if (telegram.isError)
    return (
      <InlineAlert tone="error">
        {friendlyError(telegram.error, 'Calls didn’t load. Refresh to try again.')}
      </InlineAlert>
    )
  const bot = telegram.data?.botUsername ?? null
  if (!telegram.data?.linked)
    return (
      <Card>
        <EmptyState
          icon={Send}
          title="Calls come from Telegram"
          body="Link Telegram, then forward a trading call to Sōba: it lands on your glasses to review."
          action={
            <Link href={settingsRoute('telegram')} className={buttonClasses('primary', 'md')}>
              Link Telegram
            </Link>
          }
        />
      </Card>
    )
  return (
    <div className="flex flex-col gap-5">
      <CallsPanel bot={bot} />
      <Scorecards />
    </div>
  )
}
