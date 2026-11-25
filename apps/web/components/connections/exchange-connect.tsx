'use client'

import { type Mode, VENUES } from '@soba/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ClipboardPaste, ExternalLink, X } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useId, useState } from 'react'
import { type ReportLine, SafetyReceipt } from '@/components/connections/connect-panel'
import { buttonClasses, CommandButton } from '@/components/ui/command-button'
import { CopyButton } from '@/components/ui/copy-button'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Stepper, StepperIndicator, StepperItem, StepperSeparator } from '@/components/ui/stepper'
import { Textarea } from '@/components/ui/textarea'
import { ApiError, api } from '@/lib/api'
import { EXCHANGE_GUIDES, type ExchangeVenue, type GuideStep } from '@/lib/exchange-guides'
import { ROUTES } from '@/lib/routes'

interface ConnectResult {
  ok: true
  ipLocked: boolean | null
  accountRef: string
  report: ReportLine[]
}

/**
 * Connect an exchange with an API key, step by step: open the exchange's key
 * page, tick exactly these permissions, lock it to Sōba's IP (order follows each
 * exchange's rules), paste. The server asks the exchange what the key can do and
 * refuses any key that could withdraw or move funds, then shows what it found.
 */
export function ExchangeConnect({
  venue,
  onDone,
  presetMode,
}: {
  venue: ExchangeVenue
  onDone: () => void
  presetMode?: Mode
}) {
  const info = VENUES[venue]
  const guide = EXCHANGE_GUIDES[venue]
  const [mode, setMode] = useState<Mode>(presetMode ?? (info.test.available ? 'test' : 'live'))
  const [apiKey, setApiKey] = useState('')
  const [secret, setSecret] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [pasteError, setPasteError] = useState<string | null>(null)
  const fieldId = useId()
  const queryClient = useQueryClient()
  const g = guide[mode]

  const egress = useQuery({
    queryKey: ['egress'],
    queryFn: () => api<{ ips: string[] }>('/api/connections/egress').then((r) => r.ips),
    staleTime: Number.POSITIVE_INFINITY,
  })

  const connect = useMutation({
    mutationFn: () =>
      api<ConnectResult>('/api/connections/exchange', {
        method: 'POST',
        json: { venue, mode, apiKey, secret, passphrase: guide.passphrase ? passphrase : undefined },
      }),
    onSuccess: async () => {
      setApiKey('')
      setSecret('')
      setPassphrase('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['connections'] }),
        queryClient.invalidateQueries({ queryKey: ['activity'] }),
      ])
    },
  })

  const ips = egress.data ?? []
  const ready = apiKey.trim().length > 0 && secret.trim().length > 0 && (!guide.passphrase || passphrase)
  const failure = connect.error instanceof ApiError ? connect.error : null

  async function paste(set: (value: string) => void) {
    setPasteError(null)
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (!text) setPasteError('Your clipboard is empty. Copy the key on the exchange first.')
      else set(text)
    } catch {
      setPasteError('Your browser blocked reading the clipboard. Paste into the box instead.')
    }
  }

  if (connect.data) {
    return (
      <SafetyReceipt
        title={`${info.name} ${mode === 'test' ? 'Practice' : 'Live'} connected`}
        accountRef={connect.data.accountRef}
        report={connect.data.report}
        actions={
          <>
            <CommandButton onClick={onDone}>Done</CommandButton>
            <Link href={ROUTES.app} className={buttonClasses('secondary')}>
              See it on Home
            </Link>
          </>
        }
      />
    )
  }

  const fields = (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (ready && !connect.isPending) connect.mutate()
      }}
    >
      <Field id={`${fieldId}-key`} label={guide.fields.apiKey} onPaste={() => void paste(setApiKey)}>
        <Input
          id={`${fieldId}-key`}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={failure ? true : undefined}
        />
      </Field>
      <Field id={`${fieldId}-secret`} label={guide.fields.secret} onPaste={() => void paste(setSecret)}>
        {guide.multilineSecret ? (
          <Textarea
            id={`${fieldId}-secret`}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            placeholder={guide.secretPlaceholder}
            aria-invalid={failure ? true : undefined}
          />
        ) : (
          <Input
            id={`${fieldId}-secret`}
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={failure ? true : undefined}
          />
        )}
      </Field>
      {guide.passphrase && (
        <Field id={`${fieldId}-pass`} label={guide.passphrase} onPaste={() => void paste(setPassphrase)}>
          <Input
            id={`${fieldId}-pass`}
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            autoComplete="off"
            aria-invalid={failure ? true : undefined}
          />
        </Field>
      )}
      {pasteError && <p className="text-[14px] text-warn">{pasteError}</p>}
      <CommandButton type="submit" className="mt-2 w-full" disabled={!ready || connect.isPending}>
        {connect.isPending ? `Checking with ${info.name}…` : 'Check and connect'}
      </CommandButton>
    </form>
  )

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        {info.test.available && !presetMode ? (
          <SegmentedControl
            label="Account type"
            size="md"
            value={mode}
            onChange={(next) => {
              setMode(next as Mode)
              connect.reset()
            }}
            options={[
              { value: 'test', label: `Practice · ${info.test.label}` },
              { value: 'live', label: 'Live' },
            ]}
          />
        ) : (
          <span className="self-start rounded-[8px] bg-control px-2.5 py-1 text-[13px] font-medium text-headline">
            {mode === 'test'
              ? `Practice · ${info.test.label}`
              : info.test.available
                ? 'Live'
                : 'Live · read-only'}
          </span>
        )}
        <p className="text-[14px] text-caption">{mode === 'test' ? info.test.note : g.liveNote}</p>
      </div>

      <Stepper orientation="vertical" value={0}>
        {[...g.steps, null].map((step, index, all) => (
          <StepperItem
            key={step?.title ?? 'paste'}
            step={index + 1}
            className="relative items-start not-last:flex-1"
          >
            <div className="flex w-full items-start gap-4 pb-8">
              <StepperIndicator className="size-7 shrink-0 bg-control text-[12px] font-semibold text-headline" />
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                {step ? (
                  <GuideStepBody step={step} ips={ips} ipsPending={egress.isPending} venueName={info.name} />
                ) : (
                  <>
                    <p className="text-[17px] tracking-[-0.02em] text-headline">Paste your key</p>
                    {fields}
                  </>
                )}
              </div>
            </div>
            {index < all.length - 1 && (
              <StepperSeparator className="absolute top-8 bottom-0 left-3.5 m-0 w-px -translate-x-1/2 bg-edge" />
            )}
          </StepperItem>
        ))}
      </Stepper>

      {connect.error && (
        <div role="alert" className="flex flex-col gap-1 border border-down/40 bg-down/5 px-4 py-3">
          <p className="text-[15px] text-down">{connect.error.message}</p>
          {failure?.fix && <p className="text-[15px] text-body">{failure.fix}</p>}
          <p className="text-[13px] text-caption">Nothing was saved.</p>
        </div>
      )}

      <p className="border-t border-edge pt-5 text-[13px] text-caption">
        Sōba asks {info.name} what the key can do before saving it, and refuses any key that can withdraw or
        move money. Keys are encrypted and deleted when you disconnect.
      </p>
    </div>
  )
}

function GuideStepBody({
  step,
  ips,
  ipsPending,
  venueName,
}: {
  step: GuideStep
  ips: string[]
  ipsPending: boolean
  venueName: string
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[17px] tracking-[-0.02em] text-headline">{step.title}</p>
          <p className="mt-1 text-[14px] text-caption">{step.detail}</p>
        </div>
        {step.kind === 'open' && (
          <a href={step.url} target="_blank" rel="noreferrer" className={buttonClasses('secondary', 'sm')}>
            {step.linkLabel ?? 'Open'} <ExternalLink aria-hidden className="size-3.5" />
            <span className="sr-only">(opens {venueName} in a new tab)</span>
          </a>
        )}
      </div>
      {step.kind === 'permissions' && (
        <div className="grid gap-4 border border-edge bg-panel p-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-medium text-caption">Turn on</p>
            <ul className="flex flex-col gap-1.5">
              {step.on.map((label) => (
                <li key={label} className="flex items-start gap-2 text-[14px] text-body">
                  <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-command" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-medium text-caption">Leave off</p>
            <ul className="flex flex-col gap-1.5">
              {step.off.map((label) => (
                <li key={label} className="flex items-start gap-2 text-[14px] text-caption">
                  <X aria-hidden className="mt-0.5 size-3.5 shrink-0 text-down" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {step.kind === 'ip' && (
        <div className="flex items-center justify-between gap-3 border border-edge bg-panel py-2 pr-2 pl-4">
          <code className="truncate font-mono text-[15px] text-headline">
            {ipsPending
              ? 'Finding Sōba’s address…'
              : ips.length
                ? ips.join(', ')
                : 'Couldn’t load Sōba’s address. Reload the page.'}
          </code>
          {ips.length > 0 && (
            <CopyButton text={ips.join(',')} variant="outline" size="sm" label="Copy" copiedLabel="Copied" />
          )}
        </div>
      )}
    </>
  )
}

function Field({
  id,
  label,
  onPaste,
  children,
}: {
  id: string
  label: string
  onPaste: () => void
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-caption">
          {label}
        </label>
        <button
          type="button"
          onClick={onPaste}
          className="touch-target flex items-center gap-1.5 rounded-[4px] text-[13px] text-caption transition-colors hover:text-headline"
        >
          <ClipboardPaste aria-hidden className="size-3.5" /> Paste
        </button>
      </div>
      {children}
    </div>
  )
}
