'use client'

import { type Mode, VENUES } from '@soba/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardPaste,
  ExternalLink,
  Info,
  Loader2,
  X,
} from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { type ReactNode, useId, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import { VenueLogo } from '@/components/kit/asset-icon'
import { Button, buttonClasses } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Textarea } from '@/components/ui/textarea'
import { WizardSteps } from '@/components/ui/wizard-steps'
import { ApiError, api } from '@/lib/api'
import { type AccountGuide, EXCHANGE_GUIDES, type ExchangeVenue } from '@/lib/exchange-guides'
import { cn } from '@/lib/utils'

/** One thing the exchange reported about the key. */
interface ReportLine {
  label: string
  status: 'pass' | 'warn' | 'info'
  detail?: string
}

interface ConnectResult {
  ok: true
  /** Where the key was filed: the account type whose host accepted it. */
  mode: Mode
  /** The key belonged to the other account type than the one picked. */
  switched: boolean
  ipLocked: boolean | null
  accountRef: string
  report: ReportLine[]
}

const STEPS = [
  { id: 'key', label: 'Make a key' },
  { id: 'paste', label: 'Paste' },
  { id: 'check', label: 'Check' },
  { id: 'done', label: 'Done' },
] as const
/** What the server checks, drawn while it does. */
const CHECKS = ['Key works', 'Real or Demo Trading', 'Can trade', 'Can’t withdraw']
/** An exchange's own words for its two account types. */
const ACCOUNT: Record<Mode, string> = { live: 'Real account', test: 'Demo Trading' }

/**
 * Connect an exchange with an API key, in four short steps: make the key
 * (which account, the page to open, tick these, leave those off, lock the
 * IP), paste it, let Sōba check it with the exchange, done. The account pick
 * only chooses the instructions: the server files the key where its host
 * accepts it, and says so when that differs.
 */
export function ExchangeConnect({
  venue,
  mode,
  onDone,
}: {
  venue: ExchangeVenue
  mode: Mode
  onDone: (filed: Mode) => void
}) {
  const info = VENUES[venue]
  const guide = EXCHANGE_GUIDES[venue]
  const [account, setAccount] = useState<Mode>(guide.demo ? mode : 'live')
  const shown = account === 'test' && guide.demo ? guide.demo : guide.real
  const [step, setStep] = useState(0)
  const [apiKey, setApiKey] = useState('')
  const [secret, setSecret] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const queryClient = useQueryClient()

  const connect = useMutation({
    mutationFn: ({ replace, real }: { replace: boolean; real: boolean }) =>
      api<ConnectResult>('/api/connections/exchange', {
        method: 'POST',
        json: {
          venue,
          mode: account,
          apiKey,
          secret,
          passphrase: guide.passphrase ? passphrase : undefined,
          replace,
          real,
        },
      }),
    onMutate: () => setStep(2),
    onSuccess: async () => {
      setApiKey('')
      setSecret('')
      setPassphrase('')
      setStep(3)
      await Promise.all(
        ['connections', 'portfolio', 'activity'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      )
    },
  })
  const failure = connect.error instanceof ApiError ? connect.error : null
  // The key's account type already has a key: ask before replacing it.
  const replaceable = failure?.status === 409 && failure.body?.replaceable === true
  // Pasted for Demo, but the exchange says it's the real account: that needs its own yes.
  const realKey = failure?.status === 409 && failure.body?.realKey === true
  const [realOk, setRealOk] = useState(false)
  const ready = apiKey.trim() && secret.trim() && (!guide.passphrase || passphrase.trim())

  return (
    <WizardSteps
      steps={STEPS}
      index={step}
      failed={step === 2 && connect.isError && !replaceable && !realKey}
    >
      {step === 0 ? (
        <div className="flex flex-col gap-5">
          {guide.demo ? (
            <SegmentedControl
              equalWidth
              label="Which account is the key from?"
              value={account}
              onChange={(v) => setAccount(v as Mode)}
              options={[
                { value: 'test', label: ACCOUNT.test },
                { value: 'live', label: ACCOUNT.live },
              ]}
              className="w-full"
            />
          ) : (
            <p className="text-sm text-muted-ink">
              {info.name} has no Demo Trading: this is your real account.
            </p>
          )}
          <GuideParts guide={shown} venue={venue} />
          <Button className="w-full" onClick={() => setStep(1)}>
            I have the key <ArrowRight className="size-4" aria-hidden />
          </Button>
        </div>
      ) : step === 1 ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready && !connect.isPending) {
              setRealOk(false)
              connect.mutate({ replace: false, real: false })
            }
          }}
        >
          <KeyField label={guide.fields.apiKey} value={apiKey} onChange={setApiKey} />
          <KeyField
            label={guide.fields.secret}
            value={secret}
            onChange={setSecret}
            secret
            multiline={guide.multilineSecret}
            placeholder={guide.secretPlaceholder}
          />
          {guide.passphrase ? (
            <KeyField label={guide.passphrase} value={passphrase} onChange={setPassphrase} secret />
          ) : null}
          <div className="mt-1 flex gap-2">
            <Button type="button" variant="ghost" onClick={() => setStep(0)}>
              Back
            </Button>
            <Button type="submit" className="flex-1" disabled={!ready}>
              Check and connect
            </Button>
          </div>
        </form>
      ) : step === 2 ? (
        <div className="flex flex-col gap-4">
          {realKey ? (
            <div className="flex flex-col gap-3 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-hairline ring-inset">
              <p className="text-md font-medium text-ink">{connect.error?.message}</p>
              <p className="text-sm text-muted-ink">
                Connect it as your real account? Sōba would trade real money with it once you confirm each
                order. It can never withdraw.
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setStep(1)}>
                  Use a Demo key
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setRealOk(true)
                    connect.mutate({ replace: false, real: true })
                  }}
                >
                  Connect Real
                </Button>
              </div>
            </div>
          ) : replaceable ? (
            <div className="flex flex-col gap-3 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-hairline ring-inset">
              <p className="text-md font-medium text-ink">{connect.error?.message}</p>
              <p className="text-sm text-muted-ink">Replace it with this key? The old one is deleted.</p>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setStep(1)}>
                  Keep the old one
                </Button>
                <Button size="sm" onClick={() => connect.mutate({ replace: true, real: realOk })}>
                  Replace it
                </Button>
              </div>
            </div>
          ) : (
            <>
              <ul className="flex flex-col gap-2.5">
                {CHECKS.map((label) => (
                  <li key={label} className="flex items-center gap-3 text-md text-body">
                    {connect.isError ? (
                      <X className="size-4 text-faint" aria-hidden />
                    ) : (
                      <Loader2 className="size-4 animate-spin text-muted-ink" aria-hidden />
                    )}
                    {label}
                  </li>
                ))}
              </ul>
              {connect.isError ? (
                <div className="flex flex-col gap-3 rounded-lg bg-down-soft px-3.5 py-3" role="alert">
                  <p className="text-md font-medium text-ink">{connect.error.message}</p>
                  {failure?.fix ? <p className="text-sm text-body">{failure.fix}</p> : null}
                  <p className="text-sm text-muted-ink">Nothing was saved.</p>
                  <Button size="sm" variant="secondary" className="self-start" onClick={() => setStep(1)}>
                    Change the key
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-ink">Asking {info.name}…</p>
              )}
            </>
          )}
        </div>
      ) : (
        <Connected
          venue={venue}
          mode={connect.data?.mode ?? account}
          switched={connect.data?.switched ?? false}
          accountRef={connect.data?.accountRef}
          report={connect.data?.report ?? []}
          onDone={() => onDone(connect.data?.mode ?? account)}
        />
      )}
    </WizardSteps>
  )
}

/** Making the key: the page to open, the boxes to tick and leave off, the IP, what matters. */
function GuideParts({ guide, venue }: { guide: AccountGuide; venue: ExchangeVenue }) {
  return (
    <>
      <Collapsible.Root className="flex flex-col gap-2">
        <a
          href={guide.open.url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-3 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-hairline ring-inset transition-colors hover:bg-control"
        >
          <VenueLogo venue={venue} size="md" />
          <span className="min-w-0 flex-1 text-md font-medium text-ink">{guide.open.label}</span>
          <ExternalLink className="size-4 text-muted-ink" aria-hidden />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        <Collapsible.Trigger className="group flex items-center gap-1 self-start text-sm text-muted-ink hover:text-ink">
          Where to click
          <ChevronDown
            className="size-3.5 transition-transform group-data-[state=open]:rotate-180"
            aria-hidden
          />
        </Collapsible.Trigger>
        <Collapsible.Content className="text-sm text-body data-[state=open]:animate-in data-[state=open]:fade-in-0">
          {guide.open.path}
        </Collapsible.Content>
      </Collapsible.Root>
      <div className="flex flex-col gap-2.5">
        <Chips label="Tick" items={guide.tick} tone="on" />
        <Chips label="Leave off" items={guide.leaveOff} tone="off" />
      </div>
      {guide.ip ? (
        <IpChip
          title={guide.ip.required ? 'Lock it to Sōba (needed to trade)' : 'Lock it to Sōba'}
          why={guide.ip.why}
        />
      ) : null}
      {guide.notes?.length ? (
        <ul className="flex flex-col gap-1.5">
          {guide.notes.map((note) => (
            <li key={note} className="flex items-start gap-2 text-sm text-muted-ink">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {note}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}

function Chips({ label, items, tone }: { label: string; items: string[]; tone: 'on' | 'off' }) {
  const Icon = tone === 'on' ? Check : X
  // A Demo key has nothing to leave off: its money is fake.
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted-ink">{label}</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li
            key={item}
            className={cn(
              'flex items-center gap-1.5 rounded-sm px-2 py-1 text-sm',
              tone === 'on' ? 'bg-up-soft text-ink' : 'bg-control text-muted-ink',
            )}
          >
            <Icon className={cn('size-3.5', tone === 'on' ? 'text-up' : 'text-down')} aria-hidden />
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Sōba's address, to lock the key to (with a copy button). */
function IpChip({ title, why }: { title: string; why: string }) {
  const egress = useQuery({
    queryKey: ['egress'],
    queryFn: () => api<{ ips: string[] }>('/api/connections/egress').then((r) => r.ips),
    staleTime: Number.POSITIVE_INFINITY,
  })
  const ips = egress.data ?? []
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted-ink">{title}</p>
      <div className="flex items-center justify-between gap-3 rounded-lg bg-raised py-1.5 pr-1.5 pl-3.5 ring-1 ring-hairline ring-inset">
        <code className="num truncate text-md text-ink">
          {egress.isPending ? 'Finding it…' : ips.length ? ips.join(', ') : 'Couldn’t load it · reload'}
        </code>
        {ips.length ? (
          <CopyButton text={ips.join(',')} variant="outline" size="sm" label="Copy" copiedLabel="Copied" />
        ) : null}
      </div>
      <p className="text-xs text-muted-ink">{why}</p>
    </div>
  )
}

function KeyField({
  label,
  value,
  onChange,
  secret,
  multiline,
  placeholder,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  secret?: boolean
  multiline?: boolean
  placeholder?: string
}) {
  const id = useId()
  const [blocked, setBlocked] = useState(false)
  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (text) onChange(text)
      setBlocked(false)
    } catch {
      setBlocked(true)
    }
  }
  const field = { id, value, autoComplete: 'off', spellCheck: false, placeholder }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-sm text-muted-ink">
          {label}
        </label>
        <button
          type="button"
          onClick={() => void paste()}
          className="touch-target flex items-center gap-1.5 text-sm text-muted-ink hover:text-ink"
        >
          <ClipboardPaste className="size-3.5" aria-hidden />
          {blocked ? 'Paste in the box' : 'Paste'}
        </button>
      </div>
      {multiline ? (
        <Textarea {...field} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input {...field} type={secret ? 'password' : 'text'} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  )
}

/** Done: what the exchange said the key can do, as ticks, then the app's page. */
function Connected({
  venue,
  mode,
  switched,
  accountRef,
  report,
  onDone,
}: {
  venue: ExchangeVenue
  mode: Mode
  switched: boolean
  accountRef?: string
  report: ReportLine[]
  onDone: () => void
}): ReactNode {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-up text-on-up">
          <Check className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-md font-semibold text-ink">
            {VENUES[venue].name} {ACCOUNT[mode]} connected
          </p>
          <p className="truncate text-sm text-muted-ink">
            <span className={mode === 'test' ? 'text-practice' : undefined}>{MODE_NAME[mode]}</span>
            {accountRef ? <span className="num"> · {accountRef}</span> : null}
          </p>
        </div>
      </div>
      {switched ? (
        <p className="flex items-start gap-2 rounded-lg bg-raised px-3.5 py-2.5 text-sm text-body">
          <Info className="mt-0.5 size-3.5 shrink-0 text-muted-ink" aria-hidden />
          {mode === 'test'
            ? `This is a Demo Trading key, so Sōba connected it as Demo Trading. It shows when Demo is on.`
            : `This is a real-account key, so Sōba connected your real ${VENUES[venue].name} account.`}
        </p>
      ) : null}
      <ul className="flex flex-wrap gap-1.5">
        {report.map((line) => (
          <li
            key={line.label}
            title={line.detail}
            className={cn(
              'flex items-center gap-1.5 rounded-sm px-2 py-1 text-sm',
              line.status === 'pass'
                ? 'bg-up-soft text-ink'
                : line.status === 'warn'
                  ? 'bg-warn-soft text-ink'
                  : 'bg-control text-muted-ink',
            )}
          >
            {line.status === 'warn' ? (
              <AlertTriangle className="size-3.5 text-warn" aria-hidden />
            ) : (
              <Check
                className={cn('size-3.5', line.status === 'pass' ? 'text-up' : 'text-faint')}
                aria-hidden
              />
            )}
            {line.label}
          </li>
        ))}
      </ul>
      {report
        .filter((line) => line.status === 'warn' && line.detail)
        .map((line) => (
          <p key={line.label} className="-mt-2 text-sm text-muted-ink">
            {line.detail}
          </p>
        ))}
      <button type="button" onClick={onDone} className={buttonClasses('primary', 'md', 'w-full')}>
        Open {VENUES[venue].name}
      </button>
    </div>
  )
}
