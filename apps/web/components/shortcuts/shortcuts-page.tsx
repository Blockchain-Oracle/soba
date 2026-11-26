'use client'

import {
  ALERTS,
  type AlertSettings,
  type GlassesSettings,
  NANSEN,
  type Shortcut,
  type ShortcutRule,
  VENUES,
} from '@soba/core'
import { BellOff, History, Plus, Zap } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { ActivityRow } from '@/components/activity/activity-page'
import { Watchlist } from '@/components/alerts/watchlist'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { InlineAlert } from '@/components/ui/inline-alert'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { friendlyError } from '@/lib/api'
import { clock } from '@/lib/format'
import {
  useActivity,
  useAlertPrefs,
  useCreateShortcut,
  useDeleteShortcut,
  useMe,
  useMute,
  usePerps,
  usePortfolio,
  useSaveGlassesSettings,
  useShortcuts,
  useTestShortcut,
  useUpdateShortcut,
  useWatchlist,
} from '@/lib/queries'
import { cn } from '@/lib/utils'
import { type Held, ShortcutEditor } from './shortcut-editor'
import { ShortcutTile } from './shortcut-tile'

type Tab = 'shortcuts' | 'prices' | 'history'

/**
 * Shortcuts (plan §R5.5): When something happens → Sōba proposes the fix on
 * your glasses (or in Telegram when they're off), and runs it only on your
 * yes. They keep running with nothing open. Price alerts on watched coins and
 * bets live here too, and Shortcut history shows how every run ended.
 */
export function ShortcutsPage() {
  const [tab, setTab] = useState<Tab>('shortcuts')
  // Links can open a tab directly (the watchlist card opens ?tab=prices).
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab')
    if (wanted === 'prices' || wanted === 'history') setTab(wanted)
  }, [])
  const watched = useWatchlist().data?.items.length ?? 0
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Shortcuts</h1>
          <p className="mt-1 text-md text-muted-ink">Trade shortcuts ask before sending.</p>
          <p className="text-md text-muted-ink">Notice shortcuts only notify.</p>
        </div>
        <MuteControl />
      </div>
      <SegmentedControl
        label="Show"
        equalWidth
        value={tab}
        onChange={(v) => setTab(v as Tab)}
        options={[
          { value: 'shortcuts', label: 'Shortcuts' },
          { value: 'prices', label: watched ? `Price alerts · ${watched}` : 'Price alerts' },
          { value: 'history', label: 'Shortcut history' },
        ]}
        className="w-full sm:w-fit"
      />
      {tab === 'shortcuts' ? <ShortcutList /> : tab === 'prices' ? <Watchlist /> : <ShortcutHistory />}
    </div>
  )
}

/** What the editor offers first: the coins, bets and apps you hold now, and today's prices. */
function useHeld(): Held {
  const portfolio = usePortfolio('me').data
  const mode = useMe().data?.viewMode ?? 'live'
  const perps = usePerps(mode).data
  return useMemo(() => {
    const connections = portfolio?.connections ?? []
    const positions = connections.flatMap((c) => c.positions)
    const marks = new Map(positions.map((p) => [p.symbol.toUpperCase(), p.markPrice]))
    const quotes = new Map((perps ?? []).map((m) => [m.symbol.toUpperCase(), m.price]))
    return {
      coins: [...new Set(positions.map((p) => p.symbol.toUpperCase()))],
      bets: connections.flatMap((c) =>
        c.predictions.map((b) => ({ tokenId: b.tokenId, title: b.title, outcome: b.outcome })),
      ),
      apps: connections.map((c) => ({ connectionId: c.connectionId, name: VENUES[c.venue].name })),
      price: (coin: string) => marks.get(coin.toUpperCase()) ?? quotes.get(coin.toUpperCase()),
    }
  }, [portfolio, perps])
}

function ShortcutList() {
  const shortcuts = useShortcuts()
  const create = useCreateShortcut()
  const update = useUpdateShortcut()
  const remove = useDeleteShortcut()
  const test = useTestShortcut()
  const held = useHeld()
  const [editing, setEditing] = useState<Shortcut | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null)
  const [testing, setTesting] = useState<string | null>(null)
  const items = shortcuts.data?.items ?? []
  const full = items.length >= (shortcuts.data?.max ?? Number.POSITIVE_INFINITY)

  const startNew = () => {
    setEditing(null)
    setError(null)
    setOpen(true)
  }
  const save = (rule: ShortcutRule, fromTemplate: boolean) => {
    setError(null)
    const done = {
      onSuccess: () => setOpen(false),
      onError: (err: Error) => setError(friendlyError(err, 'Couldn’t save it. Try again.')),
    }
    if (editing) update.mutate({ id: editing.id, rule }, done)
    else create.mutate({ rule, source: fromTemplate ? 'template' : 'website' }, done)
  }
  const runTest = (s: Shortcut) => {
    setTesting(s.id)
    setNotice(null)
    test.mutate(s.id, {
      onSuccess: ({ where }) =>
        setNotice({
          tone: 'info',
          text:
            where === 'lens'
              ? `“${s.name}” was sent to your glasses, marked as a test. Its action sends nothing.`
              : 'The test was sent to Telegram. No trade was sent.',
        }),
      onError: (err) => setNotice({ tone: 'error', text: friendlyError(err, 'The test didn’t go out.') }),
      onSettled: () => setTesting(null),
    })
  }

  return (
    <div className="flex flex-col gap-5">
      {notice && (
        <InlineAlert
          tone={notice.tone}
          action={
            <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>
              OK
            </Button>
          }
        >
          {notice.text}
        </InlineAlert>
      )}
      {shortcuts.isPending ? (
        <Loading label="Loading shortcuts" className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48 rounded-lg" />
          ))}
        </Loading>
      ) : shortcuts.isError ? (
        <InlineAlert tone="error">
          {friendlyError(shortcuts.error, 'Couldn’t load your shortcuts.')}
        </InlineAlert>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={Zap}
            title="No shortcuts yet"
            body="Pick one to start: “liq under 5% → close half” is a good first."
            action={<Button onClick={startNew}>New shortcut</Button>}
          />
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" aria-label="Your shortcuts">
          {items.map((s) => (
            <ShortcutTile
              key={s.id}
              shortcut={s}
              testing={testing === s.id}
              onToggle={(on) => update.mutate({ id: s.id, on })}
              onTest={() => runTest(s)}
              onEdit={() => {
                setEditing(s)
                setError(null)
                setOpen(true)
              }}
              onDelete={() => remove.mutate(s.id)}
            />
          ))}
          {!full && (
            <li>
              <button
                type="button"
                onClick={startNew}
                className="flex h-full min-h-48 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-hairline text-muted-ink transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-ink"
              >
                <Plus className="size-5" aria-hidden />
                <span className="text-sm font-medium">New shortcut</span>
              </button>
            </li>
          )}
        </ul>
      )}
      <AlsoTell />
      {shortcuts.data && (
        <ShortcutEditor
          open={open}
          onOpenChange={setOpen}
          editing={editing}
          templates={shortcuts.data.templates}
          doFor={shortcuts.data.doFor}
          held={held}
          saving={create.isPending || update.isPending}
          error={error}
          onSave={save}
        />
      )}
    </div>
  )
}

/** Things that just happen (not rules you set): a switch each. */
const NOTICES: { key: keyof AlertSettings; title: string; note?: string }[] = [
  { key: 'fills', title: 'An order fills outside Sōba' },
  { key: 'calls', title: 'A Telegram call arrives' },
  { key: 'walletMoves', title: 'Money moves in a wallet', note: `$${NANSEN.walletAlertMinUsd}+` },
]

function AlsoTell() {
  const prefs = useAlertPrefs()
  const save = useSaveGlassesSettings()
  const [error, setError] = useState<string | null>(null)
  const settings = prefs.data?.settings
  const update = (next: GlassesSettings) => {
    setError(null)
    save.mutate(next, { onError: (err) => setError(friendlyError(err, 'Couldn’t save that. Try again.')) })
  }
  return (
    <Card padded={false} aria-labelledby="also-title">
      <h2 id="also-title" className="px-4 pt-4 text-sm font-medium text-muted-ink sm:px-5">
        Also tell me when
      </h2>
      {!settings ? (
        <Loading label="Loading" className="flex flex-col gap-2 p-5">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </Loading>
      ) : (
        <ul className="divide-y divide-hairline">
          {NOTICES.map((n) => {
            const current = settings.alerts[n.key] as { on: boolean }
            return (
              <li key={n.key} className="flex min-h-14 items-center gap-3 px-4 py-2 sm:px-5">
                <span className={cn('min-w-0 flex-1 text-md', current.on ? 'text-ink' : 'text-muted-ink')}>
                  {n.title}
                </span>
                {n.note && <span className="num text-sm text-muted-ink">{n.note}</span>}
                <Switch
                  checked={current.on}
                  onChange={(on) =>
                    update({ ...settings, alerts: { ...settings.alerts, [n.key]: { ...current, on } } })
                  }
                  label={n.title}
                />
              </li>
            )
          })}
        </ul>
      )}
      {error && (
        <InlineAlert tone="error" className="mx-5 mb-4">
          {error}
        </InlineAlert>
      )}
    </Card>
  )
}

/** Every run: asked, done, not done, expired, skipped, notified; newest first. */
function ShortcutHistory() {
  const activity = useActivity('shortcuts')
  const items = activity.data?.pages.flatMap((p) => p.activity) ?? []
  return (
    <Card padded={false} aria-label="Shortcut history">
      {activity.isPending ? (
        <Loading label="Loading history" className="flex flex-col gap-2 p-5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </Loading>
      ) : items.length === 0 ? (
        <EmptyState
          icon={History}
          title="No shortcut events yet"
          body="Each time a shortcut fires, how it ended shows here. Fills are in Activity."
        />
      ) : (
        <>
          <ul>
            {items.map((item) => (
              <ActivityRow key={item.id} item={item} />
            ))}
          </ul>
          {activity.hasNextPage && (
            <div className="p-3 text-center">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => activity.fetchNextPage()}
                disabled={activity.isFetchingNextPage}
              >
                {activity.isFetchingNextPage ? 'Loading…' : 'Show more'}
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  )
}

/** Pause everything on the lens for 15 minutes (shortcuts still record what they'd have asked), or unpause. */
function MuteControl() {
  const prefs = useAlertPrefs()
  const mute = useMute()
  const until = prefs.data?.mutedUntil ?? null
  if (prefs.isPending) return <Skeleton className="h-9 w-36 rounded-md" />
  return (
    <div className="flex items-center gap-2" role="status">
      {until !== null ? (
        <>
          <span className="inline-flex h-9 items-center gap-2 rounded-md bg-warn-soft px-3 text-md font-medium text-warn">
            <BellOff className="size-4" aria-hidden />
            Paused till {clock(until)}
          </span>
          <Button variant="secondary" size="sm" onClick={() => mute.mutate(false)} disabled={mute.isPending}>
            Resume
          </Button>
        </>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => mute.mutate(true)} disabled={mute.isPending}>
          <BellOff className="size-4" aria-hidden />
          Pause alerts and requests for {ALERTS.muteMs / 60_000} min
        </Button>
      )}
    </div>
  )
}
