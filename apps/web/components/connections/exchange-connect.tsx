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
  Loader2,
  X,
} from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { type ReactNode, useId, useState } from 'react'
import { MODE_NAME } from '@/components/app/mode-switch'
import type { ReportLine } from '@/components/connections/safety-receipt'
import { VenueLogo } from '@/components/kit/asset-icon'
import { Button, buttonClasses } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { WizardSteps } from '@/components/ui/wizard-steps'
import { ApiError, api } from '@/lib/api'
import { EXCHANGE_GUIDES, type ExchangeVenue, type GuideStep } from '@/lib/exchange-guides'
import { cn } from '@/lib/utils'

interface ConnectResult {
  ok: true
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
/** What the server checks, drawn while it does (`34-connect-flows.md`, exchanges ③). */
const CHECKS = ['Key works', 'Can trade', 'Can’t withdraw']

/**
 * Connect an exchange with an API key, in four short steps: make the key
 * (open the page, tick these, leave those off, lock the IP), paste it, let
 * Sōba check it with the exchange, done. Pictures and chips, not paragraphs;
 * the menu path is one tap away under "Where to click".
 */
export function ExchangeConnect({
  venue,
  mode,
  onDone,
}: {
  venue: ExchangeVenue
  mode: Mode
  onDone: () => void
}) {
  const info = VENUES[venue]
  const guide = EXCHANGE_GUIDES[venue]
  const steps = guide[mode].steps
  const [step, setStep] = useState(0)
  const [apiKey, setApiKey] = useState('')
  const [secret, setSecret] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const queryClient = useQueryClient()

  const connect = useMutation({
    mutationFn: () =>
      api<ConnectResult>('/api/connections/exchange', {
        method: 'POST',
        json: { venue, mode, apiKey, secret, passphrase: guide.passphrase ? passphrase : undefined },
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
  const ready = apiKey.trim() && secret.trim() && (!guide.passphrase || passphrase.trim())

  return (
    <WizardSteps steps={STEPS} index={step} failed={step === 2 && connect.isError}>
      {step === 0 ? (
        <div className="flex flex-col gap-5">
          {steps.map((s) => (
            <GuidePart key={s.title} step={s} venueName={info.name} venue={venue} />
          ))}
          <Button className="w-full" onClick={() => setStep(1)}>
            I have the key <ArrowRight className="size-4" aria-hidden />
          </Button>
        </div>
      ) : step === 1 ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready && !connect.isPending) connect.mutate()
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
        </div>
      ) : (
        <Connected
          venue={venue}
          mode={mode}
          accountRef={connect.data?.accountRef}
          report={connect.data?.report ?? []}
          onDone={onDone}
        />
      )}
    </WizardSteps>
  )
}

/** One part of making the key: the page to open, the boxes to tick, the IP to lock to. */
function GuidePart({ step, venueName, venue }: { step: GuideStep; venueName: string; venue: ExchangeVenue }) {
  if (step.kind === 'open')
    return (
      <Collapsible.Root className="flex flex-col gap-2">
        <a
          href={step.url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-3 rounded-lg bg-raised px-3.5 py-3 ring-1 ring-hairline ring-inset transition-colors hover:bg-control"
        >
          <VenueLogo venue={venue} size="md" />
          <span className="min-w-0 flex-1 text-md font-medium text-ink">{step.title}</span>
          <ExternalLink className="size-4 text-muted-ink" aria-hidden />
          <span className="sr-only">(opens {venueName} in a new tab)</span>
        </a>
        <Collapsible.Trigger className="group flex items-center gap-1 self-start text-sm text-muted-ink hover:text-ink">
          Where to click
          <ChevronDown
            className="size-3.5 transition-transform group-data-[state=open]:rotate-180"
            aria-hidden
          />
        </Collapsible.Trigger>
        <Collapsible.Content className="text-sm text-body data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=open]:fade-in-0">
          {step.detail}
        </Collapsible.Content>
      </Collapsible.Root>
    )
  if (step.kind === 'permissions')
    return (
      <div className="flex flex-col gap-2.5">
        <Chips label="Tick" items={step.on} tone="on" />
        <Chips label="Leave off" items={step.off} tone="off" />
      </div>
    )
  if (step.kind === 'ip') return <IpChip title={step.title} />
  return (
    <p className="flex items-center gap-2 text-sm text-muted-ink">
      <Check className="size-3.5 text-up" aria-hidden />
      {step.title}
    </p>
  )
}

function Chips({ label, items, tone }: { label: string; items: string[]; tone: 'on' | 'off' }) {
  const Icon = tone === 'on' ? Check : X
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
function IpChip({ title }: { title: string }) {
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
  accountRef,
  report,
  onDone,
}: {
  venue: ExchangeVenue
  mode: Mode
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
            {VENUES[venue].name} connected · {MODE_NAME[mode]}
          </p>
          {accountRef ? <p className="num truncate text-sm text-muted-ink">{accountRef}</p> : null}
        </div>
      </div>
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
