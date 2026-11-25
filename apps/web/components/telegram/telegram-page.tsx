'use client'

import { CALLS, type TelegramDto } from '@soba/core'
import { ExternalLink, Loader2, Smartphone } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { renderSVG } from 'uqr'
import { buttonClasses, CommandButton } from '@/components/ui/command-button'
import { CopyButton } from '@/components/ui/copy-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Switch } from '@/components/ui/switch'
import { friendlyError } from '@/lib/api'
import {
  useCalls,
  useSendSummary,
  useTelegram,
  useTelegramLink,
  useTelegramSettings,
  useUnfollowChannel,
  useUnlinkTelegram,
} from '@/lib/queries'
import { useConfirmFocus } from '@/lib/use-confirm-focus'
import { useFocusOnMount } from '@/lib/use-focus-on-mount'
import { useMediaQuery } from '@/lib/use-media-query'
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
          <h1 className="text-heading text-headline">Telegram</h1>
          <p className="text-support mt-1 text-caption">
            Calls you send the Sōba bot land on your glasses, ready to copy with a tap.
          </p>
        </div>
        {bot && (
          <a
            href={`https://t.me/${bot}`}
            target="_blank"
            rel="noreferrer"
            className={buttonClasses('secondary', 'sm')}
          >
            <Image src="/logos/telegram.svg" alt="" width={16} height={16} className="size-4" />@{bot}
            <ExternalLink aria-hidden className="size-3.5 text-caption" />
            <span className="sr-only">(opens Telegram in a new tab)</span>
          </a>
        )}
      </div>

      {telegram.isPending ? (
        <div
          className="h-48 animate-pulse rounded-[20px] bg-control"
          role="status"
          aria-label="Loading Telegram"
        />
      ) : telegram.isError ? (
        <p className="panel p-5 text-[14px] text-down">
          {friendlyError(telegram.error, 'Telegram settings didn’t load. Refresh to try again.')}
        </p>
      ) : !telegram.data?.available ? (
        <div className="panel p-6 text-[14px] text-caption">
          <p className="font-medium text-headline">Telegram isn’t set up on this server yet</p>
          <p className="mt-1">The bot needs its token before it can link accounts.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex min-w-0 flex-col gap-5">
            {!linked && <ConnectTelegram bot={bot} onWaiting={setWaiting} />}
            {linked && <CallsPanel bot={bot} />}
            {linked && <Scorecards />}
          </div>
          <div className="flex flex-col gap-5">
            {linked && <LinkedCard linked={linked} parsing={telegram.data.parsing} />}
            <HowToSend bot={bot} />
            {linked && <Channels />}
          </div>
        </div>
      )}
    </div>
  )
}

/** Link: a one-time deep link opens the bot; pressing Start links this account. */
function ConnectTelegram({ bot, onWaiting }: { bot: string | null; onWaiting: (on: boolean) => void }) {
  const phone = useMediaQuery('(max-width: 640px)')
  const link = useTelegramLink()
  const [state, setState] = useState<{ url: string; expiresAt: number } | null>(null)
  const [expired, setExpired] = useState(false)
  const waitingRef = useFocusOnMount<HTMLParagraphElement>(state !== null)

  useEffect(() => {
    if (!state) return
    const left = state.expiresAt - Date.now()
    const timer = setTimeout(() => {
      setExpired(true)
      onWaiting(false)
    }, left)
    return () => clearTimeout(timer)
  }, [state, onWaiting])

  const start = () => {
    setExpired(false)
    link.mutate(undefined, {
      onSuccess: (result) => {
        setState(result)
        onWaiting(true)
        // On a phone, go straight to Telegram.
        if (phone) window.location.href = result.url
      },
    })
  }

  return (
    <section aria-labelledby="connect" className="panel p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <Image src="/logos/telegram.svg" alt="" width={40} height={40} className="size-10" />
        <div>
          <h2 id="connect" className="text-[18px] font-bold text-headline">
            Connect Telegram
          </h2>
          <p className="text-[14px] text-caption">Link {bot ? `@${bot}` : 'the Sōba bot'} to this account.</p>
        </div>
      </div>

      {!state || expired ? (
        <div className="mt-5 flex flex-col gap-4">
          <ol className="flex flex-col gap-2 text-[14px] text-body">
            <li>1. Press Connect. Telegram opens the Sōba bot.</li>
            <li>2. Press Start there. That links it.</li>
            <li>3. Allow call reading, then forward it a call.</li>
          </ol>
          {expired && (
            <p role="status" className="text-[14px] text-warn">
              That link expired. Press Connect for a new one.
            </p>
          )}
          <CommandButton onClick={start} disabled={link.isPending} className="w-fit">
            {link.isPending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            Connect Telegram
          </CommandButton>
          {link.isError && (
            <p role="alert" className="text-[14px] text-down">
              {friendlyError(link.error, 'Couldn’t make a link. Try again.')}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-5">
          {!phone && (
            <div className="flex flex-col items-start gap-3">
              <p className="text-[15px] text-body">Scan with your phone, or open it here.</p>
              <div
                aria-label="QR code that opens the Sōba bot in Telegram"
                role="img"
                className="w-[200px] rounded-[16px] bg-white p-3 [&_svg]:h-auto [&_svg]:w-full"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: uqr returns a self-contained SVG of the link Sōba made
                dangerouslySetInnerHTML={{ __html: renderSVG(state.url, { border: 0 }) }}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={state.url}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses(phone ? 'primary' : 'secondary')}
            >
              <Smartphone aria-hidden className="size-4" /> Open Telegram
            </a>
            <CopyButton label="Copy link" text={state.url} size="sm" />
          </div>
          <p
            ref={waitingRef}
            tabIndex={-1}
            role="status"
            className="flex items-center gap-2 text-[14px] text-caption outline-none"
          >
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Waiting for Telegram. Press Start in the chat with the bot.
          </p>
        </div>
      )}
    </section>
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
    <section aria-labelledby="linked" className="panel p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <Image src="/logos/telegram.svg" alt="" width={36} height={36} className="size-9" />
        <div className="min-w-0">
          <h2 id="linked" className="truncate text-[16px] font-bold text-headline">
            {linked.name}
          </h2>
          <p className="text-[13px] text-caption">
            {linked.username ? `@${linked.username} · ` : ''}linked {since}
          </p>
        </div>
      </div>

      {!parsing && (
        <p className="mt-4 rounded-[12px] bg-warn-soft px-3 py-2 text-[13px] text-warn">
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
              <p className="text-[15px] font-semibold text-headline">Daily summary</p>
              <p className="text-[13px] text-caption">What it’s all worth and the day’s change</p>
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
              <p className="text-[12px] text-caption">
                Your time{linked.timeZone ? ` (${linked.timeZone})` : ''}.{' '}
                <button
                  type="button"
                  onClick={() => summary.mutate()}
                  disabled={summary.isPending}
                  className="touch-target font-medium text-command underline-offset-2 hover:underline"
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
            <p className="text-[14px] text-headline">
              Unlink Telegram? Calls you send the bot stop reaching Sōba.
            </p>
            <div className="flex gap-2">
              <CommandButton
                ref={focus.confirm}
                size="sm"
                variant="secondary"
                onClick={() => unlink.mutate(undefined, { onSuccess: () => setConfirming(false) })}
                disabled={unlink.isPending}
              >
                Unlink
              </CommandButton>
              <CommandButton size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Keep linked
              </CommandButton>
            </div>
          </div>
        ) : (
          <button
            ref={focus.trigger}
            type="button"
            onClick={() => setConfirming(true)}
            className="touch-target text-[13px] font-medium text-caption hover:text-down"
          >
            Unlink Telegram
          </button>
        )}
      </div>
      {settings.isError && (
        <p role="alert" className="mt-2 text-[13px] text-down">
          {friendlyError(settings.error, 'Couldn’t save that. Try again.')}
        </p>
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
        <p className="text-[15px] font-semibold text-headline">{props.title}</p>
        <p className="text-[13px] text-caption">{props.note}</p>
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
    <section aria-labelledby="how" className="panel p-5 sm:p-6">
      <h2 id="how" className="text-[16px] font-bold text-headline">
        Three ways to send calls
      </h2>
      <ol className="mt-3 flex flex-col gap-3">
        {ways.map((way, i) => (
          <li key={way.title} className="flex gap-3">
            <span className="num grid size-7 shrink-0 place-items-center rounded-[8px] bg-control text-[13px] font-semibold text-headline">
              {i + 1}
            </span>
            <div>
              <p className="text-[14px] font-semibold text-headline">{way.title}</p>
              <p className="text-[13px] text-caption">{way.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[12px] text-caption">
        The bot never trades. A call waits on your glasses until you tap Copy, with a read-back first.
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
    <section aria-labelledby="channels" className="panel p-5 sm:p-6">
      <h2 id="channels" className="text-[16px] font-bold text-headline">
        Your channels
      </h2>
      <ul className="mt-2 divide-y divide-rule">
        {channels.map((ch) => (
          <li key={ch.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium text-headline">{ch.title}</p>
              <p className="text-[12px] text-caption">
                {ch.botAdmin ? 'Bot is an admin' : 'Bot was removed'}
              </p>
            </div>
            <CommandButton
              size="sm"
              variant="ghost"
              onClick={() => unfollow.mutate(ch.id)}
              disabled={unfollow.isPending}
              className="text-caption"
            >
              Stop<span className="sr-only"> getting calls from {ch.title}</span>
            </CommandButton>
          </li>
        ))}
      </ul>
    </section>
  )
}
