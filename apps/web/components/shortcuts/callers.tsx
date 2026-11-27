'use client'

import type { CallDto, ScorecardDto } from '@soba/core'
import { BellOff, ChevronDown, Forward, Send } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { AssetIcon } from '@/components/kit/asset-icon'
import { Badge } from '@/components/ui/badge'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { friendlyError } from '@/lib/api'
import { outcomeChip, statusChip, ticketLine } from '@/lib/calls'
import { ago, signedPercent } from '@/lib/format'
import { useCalls, useFollowChannel, useIgnoreCall, useMuteCaller, useTelegram } from '@/lib/queries'
import { settingsRoute } from '@/lib/routes'
import { cn } from '@/lib/utils'

/** One caller: who sent the calls, its record, and its calls newest first. */
interface Caller {
  key: string
  title: string
  url: string | null
  card: ScorecardDto | undefined
  calls: CallDto[]
}

/**
 * Automate → Callers (`too much on screen` rule: group, then open one): calls
 * waiting for you on top, then one row per caller with its record ("12 calls ·
 * 58% target first") that opens to its recent calls.
 */
export function Callers() {
  const telegram = useTelegram()
  const calls = useCalls()
  const callers = useMemo<Caller[]>(() => {
    const cards = new Map((calls.data?.scorecards ?? []).map((c) => [c.sourceId, c]))
    const by = new Map<string, Caller>()
    for (const call of calls.data?.calls ?? []) {
      const key = call.source.id ?? call.source.title
      const caller = by.get(key) ?? {
        key,
        title: call.source.title,
        url: call.source.url,
        card: call.source.id ? cards.get(call.source.id) : undefined,
        calls: [],
      }
      caller.calls.push(call)
      by.set(key, caller)
    }
    return [...by.values()].sort((a, b) => (b.calls[0]?.receivedAt ?? 0) - (a.calls[0]?.receivedAt ?? 0))
  }, [calls.data])

  if (telegram.isPending || calls.isPending)
    return (
      <Loading label="Loading calls" className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 rounded-md" />
        ))}
      </Loading>
    )
  if (telegram.isError || calls.isError)
    return (
      <InlineAlert tone="error">
        {friendlyError(telegram.error ?? calls.error, 'Calls didn’t load. Refresh to try again.')}
      </InlineAlert>
    )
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
  const bot = telegram.data.botUsername
  const waiting = (calls.data?.calls ?? []).filter((c) => c.status === 'armed')
  if (callers.length === 0)
    return (
      <Card>
        <EmptyState
          icon={Forward}
          title="No calls yet"
          body={`Forward a trading call to ${bot ? `@${bot}` : 'the bot'} in Telegram. It shows up here and on your glasses within seconds.`}
        />
      </Card>
    )
  return (
    <div className="flex flex-col gap-5">
      {waiting.length > 0 && (
        <section aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="mb-2 text-sm font-medium text-muted-ink">
            Waiting for you
          </h2>
          <Card padded={false} className="overflow-hidden">
            <ul>
              {waiting.map((call) => (
                <CallRow key={call.id} call={call} ignorable />
              ))}
            </ul>
          </Card>
        </section>
      )}
      <section aria-labelledby="callers-title">
        <h2 id="callers-title" className="mb-2 text-sm font-medium text-muted-ink">
          Callers
        </h2>
        <Card padded={false} className="overflow-hidden">
          <ul>
            {callers.map((caller) => (
              <CallerRow key={caller.key} caller={caller} />
            ))}
          </ul>
        </Card>
      </section>
    </div>
  )
}

/** A caller in one line; opened, its recent calls. */
function CallerRow({ caller }: { caller: Caller }) {
  const [open, setOpen] = useState(false)
  const rate = caller.card?.hitRate
  return (
    <li className="border-b border-hairline last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-control text-sm font-semibold text-ink">
          {caller.title.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-md font-medium text-ink">{caller.title}</span>
          <span className="flex items-center gap-1.5 truncate text-xs text-muted-ink">
            {caller.card?.muted && (
              <span className="inline-flex items-center gap-1 text-faint">
                <BellOff className="size-3" aria-hidden /> Muted ·
              </span>
            )}
            {caller.calls.length} {caller.calls.length === 1 ? 'call' : 'calls'}
            {caller.calls[0] ? ` · last ${ago(caller.calls[0].receivedAt)}` : ''}
          </span>
        </span>
        {rate !== null && rate !== undefined ? (
          <span className="flex shrink-0 flex-col items-end">
            <span className={cn('num text-md font-semibold', rate >= 0.5 ? 'text-up' : 'text-down')}>
              {Math.round(rate * 100)}%
            </span>
            <span className="text-2xs text-faint">
              target first
              {caller.card?.avgResult !== null && caller.card?.avgResult !== undefined
                ? ` · avg ${signedPercent(caller.card.avgResult, 1)}`
                : ''}
            </span>
          </span>
        ) : caller.card?.open ? (
          <span className="shrink-0 text-xs text-muted-ink">{caller.card.open} playing out</span>
        ) : null}
        <ChevronDown
          className={cn('size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <div className="border-t border-hairline bg-sunken/40">
          {caller.card?.canFollow && <FollowRow sourceId={caller.card.sourceId} />}
          {caller.card?.canMute && <MuteRow sourceId={caller.card.sourceId} muted={caller.card.muted} />}
          <ul className="pl-5">
            {caller.calls.slice(0, 10).map((call) => (
              <CallRow key={call.id} call={call} />
            ))}
          </ul>
        </div>
      )}
    </li>
  )
}

/** A channel Sōba reads that you only forwarded from: Follow brings its calls to you by themselves. */
function FollowRow({ sourceId }: { sourceId: string }) {
  const followChannel = useFollowChannel()
  return (
    <div className="flex items-center gap-3 border-b border-hairline px-4 py-3 sm:px-5">
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink">Follow this caller</span>
        <span className="block text-xs text-muted-ink">
          {followChannel.isError
            ? friendlyError(followChannel.error, 'Couldn’t follow it. Try again')
            : 'Its calls come to your glasses and Telegram by themselves'}
        </span>
      </span>
      <Button
        size="sm"
        variant="secondary"
        disabled={followChannel.isPending}
        onClick={() => followChannel.mutate(sourceId)}
      >
        Follow
      </Button>
    </div>
  )
}

/** A channel that sends its calls by itself: muted, they're still read and scored, and show nowhere. */
function MuteRow({ sourceId, muted }: { sourceId: string; muted: boolean }) {
  const mute = useMuteCaller()
  return (
    <div className="flex items-center gap-3 border-b border-hairline px-4 py-3 sm:px-5">
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-ink">Mute this caller</span>
        <span className="block text-xs text-muted-ink">
          {muted
            ? 'Its calls are still scored, and show nowhere'
            : 'Its calls come to your glasses and Telegram'}
        </span>
      </span>
      <Switch
        label="Mute this caller"
        checked={muted}
        disabled={mute.isPending}
        onChange={(on) => mute.mutate({ id: sourceId, muted: on })}
      />
    </div>
  )
}

/** One call: the coin, the trade in one line, how it went. */
function CallRow({ call, ignorable = false }: { call: CallDto; ignorable?: boolean }) {
  const ignore = useIgnoreCall()
  const t = call.ticket
  const outcome = outcomeChip(call)
  const status = statusChip(call)
  return (
    <li className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-b-0 sm:px-5">
      <AssetIcon symbol={t.symbol} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-md text-ink">
          {t.symbol} <span className={t.side === 'long' ? 'text-up' : 'text-down'}>{t.side}</span>
          {t.leverage ? ` ${t.leverage}x` : ''}
        </span>
        <span className="num block truncate text-xs text-muted-ink">
          {ticketLine(call)} · {ago(call.receivedAt)}
        </span>
      </span>
      {outcome ? (
        <Badge tone={outcome.tone === 'up' ? 'up' : outcome.tone === 'down' ? 'down' : 'neutral'}>
          {outcome.text}
        </Badge>
      ) : (
        <Badge tone={status.tone === 'action' ? 'accent' : 'neutral'}>{status.text}</Badge>
      )}
      {ignorable && (
        <Button variant="ghost" size="sm" disabled={ignore.isPending} onClick={() => ignore.mutate(call.id)}>
          Ignore<span className="sr-only"> the {t.symbol} call</span>
        </Button>
      )}
    </li>
  )
}
