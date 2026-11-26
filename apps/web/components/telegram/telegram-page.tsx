'use client'

import { CALLS, type TelegramDto } from '@soba/core'
import { AtSign, ExternalLink, Forward, Megaphone } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { TelegramLinker } from '@/components/overview/qr-card'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InlineAlert } from '@/components/ui/inline-alert'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { friendlyError } from '@/lib/api'
import {
  useCalls,
  useSendSummary,
  useTelegram,
  useTelegramSettings,
  useUnfollowChannel,
  useUnlinkTelegram,
} from '@/lib/queries'
import { useConfirmFocus } from '@/lib/use-confirm-focus'
import { CallsPanel, Scorecards } from './calls-panel'

/**
 * Telegram (T1–T6, W8): link the Sōba bot, then calls you send it land on your
 * glasses ready to copy with a tap. The bot reads and reports; it never trades.
 */
export function TelegramPage() {
  const [waiting, setWaiting] = useState(false)
  const telegram = useTelegram(waiting)
  const linked = telegram.data?.linked ?? null
  const bot = telegram.data?.botUsername ?? null

  useEffect(() => {
    if (linked) setWaiting(false)
  }, [linked])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Telegram</h1>
          <p className="mt-1 text-md text-muted-ink">Trading calls, straight to your glasses.</p>
        </div>
        {bot && (
          <a
            href={`https://t.me/${bot}`}
            target="_blank"
            rel="noreferrer"
            className={buttonClasses('secondary', 'sm')}
          >
            <Image src="/logos/telegram.svg" alt="" width={16} height={16} className="size-4" />@{bot}
            <ExternalLink aria-hidden className="size-3.5 text-muted-ink" />
            <span className="sr-only">(opens Telegram in a new tab)</span>
          </a>
        )}
      </div>

      {telegram.isPending ? (
        <Loading label="Loading Telegram">
          <Skeleton className="h-48 rounded-xl" />
        </Loading>
      ) : telegram.isError ? (
        <InlineAlert tone="error">
          {friendlyError(telegram.error, 'Telegram settings didn’t load. Refresh to try again.')}
        </InlineAlert>
      ) : !telegram.data?.available ? (
        <div className="rounded-lg bg-surface shadow-sm p-6 text-md text-muted-ink">
          <p className="font-medium text-ink">Telegram isn’t set up on this server yet</p>
          <p className="mt-1">The bot needs its token before it can link accounts.</p>
        </div>
      ) : !linked ? (
        <ConnectHero bot={bot} />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex min-w-0 flex-col gap-5">
            <CallsPanel bot={bot} />
            <Scorecards />
          </div>
          <div className="flex flex-col gap-5">
            <LinkedCard linked={linked} parsing={telegram.data.parsing} />
            <HowToSend bot={bot} />
            <Channels />
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Not linked yet: one card. The link (QR for your phone, or open it here),
 * then the three ways calls reach your glasses, a few words each.
 */
function ConnectHero({ bot }: { bot: string | null }) {
  const handle = bot ? `@${bot}` : 'the Sōba bot'
  const ways = [
    { icon: Forward, title: 'Forward a call', text: `From any chat to ${handle}` },
    { icon: AtSign, title: 'Tag it in a group', text: `Reply and mention ${handle}` },
    { icon: Megaphone, title: 'Add it to a channel', text: 'As admin: every call reaches you' },
  ]
  return (
    <Card className="flex flex-col gap-6 p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <Image src="/logos/telegram.svg" alt="" width={40} height={40} className="size-10" />
        <div>
          <h2 className="text-lg font-semibold text-ink">Connect Telegram</h2>
          <p className="text-sm text-muted-ink">Calls land on your glasses, ready to copy with a tap.</p>
        </div>
      </div>
      <TelegramLinker layout="row" />
      <div className="border-t border-hairline pt-5">
        <p className="mb-3 text-sm font-medium text-ink">Then send it calls</p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {ways.map((way) => (
            <li key={way.title} className="flex items-start gap-3 rounded-lg bg-raised p-3">
              <way.icon className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
              <span>
                <span className="block text-sm font-medium text-ink">{way.title}</span>
                <span className="block text-xs text-muted-ink">{way.text}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-ink">
          The bot never trades. Every copy shows a read-back first.
        </p>
      </div>
    </Card>
  )
}

const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`

/** The linked account: consent for reading calls, what Telegram sends, and unlink. */
function LinkedCard({ linked, parsing }: { linked: NonNullable<TelegramDto['linked']>; parsing: boolean }) {
  const settings = useTelegramSettings()
  const summary = useSendSummary()
  const unlink = useUnlinkTelegram()
  const [confirming, setConfirming] = useState(false)
  const focus = useConfirmFocus(confirming)
  const set = (patch: Parameters<typeof settings.mutate>[0]) => settings.mutate(patch)
  const since = new Date(linked.linkedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

  return (
    <section aria-labelledby="linked" className="rounded-lg bg-surface shadow-sm p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <Image src="/logos/telegram.svg" alt="" width={36} height={36} className="size-9" />
        <div className="min-w-0">
          <h2 id="linked" className="truncate text-lg font-bold text-ink">
            {linked.name}
          </h2>
          <p className="text-sm text-muted-ink">
            {linked.username ? `@${linked.username} · ` : ''}linked {since}
          </p>
        </div>
      </div>

      {!parsing && (
        <p className="mt-4 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
          Call reading isn’t available on this server yet. Calls you send will wait for it.
        </p>
      )}

      <ul className="mt-3 divide-y divide-rule">
        <SettingRow
          title="Read my calls"
          note="Each call you send the bot goes to OpenAI to be read. Only the ticket is kept, never your message."
          checked={linked.consent}
          onChange={(consent) => set({ consent })}
        />
        <SettingRow
          title="Trade receipts"
          note="Every trade from your glasses, and fills from anywhere"
          checked={linked.receipts}
          onChange={(receipts) => set({ receipts })}
        />
        <SettingRow
          title="Alerts"
          note="The alerts your glasses show, here too"
          checked={linked.alerts}
          onChange={(alerts) => set({ alerts })}
        />
        <li className="flex flex-col gap-3 py-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-ink">Daily summary</p>
              <p className="text-sm text-muted-ink">What it’s all worth and the day’s change</p>
            </div>
            <Switch
              checked={linked.dailySummary}
              label="Daily summary"
              onChange={(dailySummary) =>
                set({ dailySummary, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
              }
            />
          </div>
          {linked.dailySummary && (
            <div className="flex flex-col gap-2">
              <SegmentedControl
                size="sm"
                label="Summary time"
                options={CALLS.summaryHours.map((h) => ({ value: String(h), label: hourLabel(h) }))}
                value={String(linked.summaryHour)}
                onChange={(v) => set({ summaryHour: Number(v) })}
                className="w-fit max-w-full overflow-x-auto"
              />
              <p className="text-xs text-muted-ink">
                Your time{linked.timeZone ? ` (${linked.timeZone})` : ''}.{' '}
                <button
                  type="button"
                  onClick={() => summary.mutate()}
                  disabled={summary.isPending}
                  className="touch-target font-medium text-accent-ink underline-offset-2 hover:underline"
                >
                  {summary.isSuccess ? 'Sent' : summary.isPending ? 'Sending…' : 'Send one now'}
                </button>
              </p>
            </div>
          )}
        </li>
      </ul>

      <div className="mt-2 border-t border-rule pt-4">
        {confirming ? (
          <div className="flex flex-col gap-3">
            <p className="text-md text-ink">Unlink Telegram? Calls you send the bot stop reaching Sōba.</p>
            <div className="flex gap-2">
              <Button
                ref={focus.confirm}
                size="sm"
                variant="secondary"
                onClick={() => unlink.mutate(undefined, { onSuccess: () => setConfirming(false) })}
                disabled={unlink.isPending}
              >
                Unlink
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Keep linked
              </Button>
            </div>
          </div>
        ) : (
          <button
            ref={focus.trigger}
            type="button"
            onClick={() => setConfirming(true)}
            className="touch-target text-sm font-medium text-muted-ink hover:text-down"
          >
            Unlink Telegram
          </button>
        )}
      </div>
      {settings.isError && (
        <InlineAlert tone="error" className="mt-2">
          {friendlyError(settings.error, 'Couldn’t save that. Try again.')}
        </InlineAlert>
      )}
    </section>
  )
}

function SettingRow(props: {
  title: string
  note: string
  checked: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <li className="flex items-start gap-3 py-4">
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-ink">{props.title}</p>
        <p className="text-sm text-muted-ink">{props.note}</p>
      </div>
      <Switch checked={props.checked} onChange={props.onChange} label={props.title} />
    </li>
  )
}

/** The three ways calls reach the bot (T2). */
function HowToSend({ bot }: { bot: string | null }) {
  const handle = bot ? `@${bot}` : 'the bot'
  const ways = [
    { title: 'Forward a call', text: `From any channel or chat to ${handle}. Screenshots work too.` },
    { title: 'Tag it in a group', text: `Reply to a call and mention ${handle}. Only you get it.` },
    {
      title: 'Add it to your channel',
      text: `Make ${handle} an admin. Every call posted there reaches you.`,
    },
  ]
  return (
    <section aria-labelledby="how" className="rounded-lg bg-surface shadow-sm p-5 sm:p-6">
      <h2 id="how" className="text-lg font-bold text-ink">
        Three ways to send calls
      </h2>
      <ol className="mt-3 flex flex-col gap-3">
        {ways.map((way, i) => (
          <li key={way.title} className="flex gap-3">
            <span className="num grid size-7 shrink-0 place-items-center rounded-sm bg-control text-sm font-semibold text-ink">
              {i + 1}
            </span>
            <div>
              <p className="text-md font-semibold text-ink">{way.title}</p>
              <p className="text-sm text-muted-ink">{way.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-muted-ink">
        Review a call on your glasses before copying it. Shortcut proposals can also be approved in Telegram;
        automatic shortcuts follow the rules you enable.
      </p>
    </section>
  )
}

/** Channels that made the bot an admin and send you their calls. */
function Channels() {
  const calls = useCalls()
  const unfollow = useUnfollowChannel()
  const channels = calls.data?.channels ?? []
  if (channels.length === 0) return null
  return (
    <section aria-labelledby="channels" className="rounded-lg bg-surface shadow-sm p-5 sm:p-6">
      <h2 id="channels" className="text-lg font-bold text-ink">
        Your channels
      </h2>
      <ul className="mt-2 divide-y divide-rule">
        {channels.map((ch) => (
          <li key={ch.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-md font-medium text-ink">{ch.title}</p>
              <p className="text-xs text-muted-ink">{ch.botAdmin ? 'Bot is an admin' : 'Bot was removed'}</p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => unfollow.mutate(ch.id)}
              disabled={unfollow.isPending}
              className="text-muted-ink"
            >
              Stop<span className="sr-only"> getting calls from {ch.title}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
