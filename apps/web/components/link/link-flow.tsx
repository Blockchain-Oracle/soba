'use client'

import { APP, type GlassView } from '@soba/core'
import { Check, ClipboardPaste } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SignIn } from '@/components/auth/sign-in'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { CommandButton, pillClasses } from '@/components/ui/command-button'
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from '@/components/ui/input-otp'
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperSeparator,
  StepperTitle,
} from '@/components/ui/stepper'
import { authClient } from '@/lib/auth-client'
import { KNOWN_DEVICE_CLIENTS } from '@/lib/config'

/** Codes shown on the glasses avoid look-alike characters. */
const USER_CODE_PATTERN = '^[A-Za-z0-9]+$'
const USER_CODE_LENGTH = 8
const STEPS = ['Sign in', 'Enter code', 'Confirm'] as const

type Stage = 'code' | 'confirm' | 'done'

/** The glasses' own setup card text, with the code filling in as it is typed. */
function setupView(code: string, host: string, checking: boolean): GlassView {
  const padded = code.padEnd(USER_CODE_LENGTH, '·')
  return {
    headerLeft: APP.name,
    headerRight: checking ? 'match?' : '',
    body: [
      { text: `Link at ${host}`, tone: 'normal' },
      { text: `code ${padded.slice(0, 4)} ${padded.slice(4)}`, tone: code ? 'bright' : 'dim' },
    ],
    hint: 'double-tap to exit',
    freshness: 'live',
  }
}

function linkedView(firstName: string, host: string): GlassView {
  return {
    headerLeft: APP.name,
    headerRight: '',
    body: [
      { text: `Linked · hi ${firstName}`, tone: 'bright' },
      { text: `Connect an app at ${host}`, tone: 'normal' },
    ],
    hint: 'double-tap to exit',
    freshness: 'live',
  }
}

export function LinkFlow() {
  const params = useSearchParams()
  const { data: session, isPending } = authClient.useSession()
  const [code, setCode] = useState((params.get('user_code') ?? '').toUpperCase())
  const [stage, setStage] = useState<Stage>('code')
  const [clientName, setClientName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [host, setHost] = useState('usesoba.xyz')
  // Each refusal shakes the glasses "no".
  const [shakes, setShakes] = useState(0)

  useEffect(() => setHost(window.location.host), [])
  useEffect(() => {
    if (error) setShakes((n) => n + 1)
  }, [error])

  const callbackPath = `/link${code ? `?user_code=${encodeURIComponent(code)}` : ''}`
  const firstName = (session?.user.name || session?.user.email || '').split(/[\s@]/)[0] || 'there'

  const check = useCallback(async (userCode: string) => {
    setBusy(true)
    setError(null)
    const { data, error } = await authClient.device({ query: { user_code: userCode } })
    setBusy(false)
    if (error || !data?.client_id) {
      setError("That code isn't valid any more. Look at your glasses for the current one.")
      return
    }
    const name = KNOWN_DEVICE_CLIENTS.get(data.client_id)
    if (!name) {
      setError("This code wasn't made by Sōba glasses, so it can't be linked here.")
      return
    }
    setClientName(name)
    setStage('confirm')
  }, [])

  // A full code from the glasses' QR goes straight to the confirm step once signed in (once).
  const autoChecked = useRef(false)
  useEffect(() => {
    if (autoChecked.current || !session || stage !== 'code' || code.length !== USER_CODE_LENGTH) return
    autoChecked.current = true
    void check(code)
  }, [session, stage, code, check])

  async function decide(action: 'approve' | 'deny') {
    setBusy(true)
    const { error } = await authClient.device[action]({ userCode: code })
    setBusy(false)
    if (error) {
      setError(`Couldn't ${action} this code. Try again.`)
      return
    }
    if (action === 'deny') {
      setStage('code')
      setCode('')
      setClientName(null)
      return
    }
    setStage('done')
  }

  async function pasteCode() {
    setError(null)
    try {
      const text = (await navigator.clipboard.readText()).replace(/[^A-Za-z0-9]/g, '').toUpperCase()
      if (text.length !== USER_CODE_LENGTH) {
        setError('There’s no 8-character code in your clipboard.')
        return
      }
      setCode(text)
      void check(text)
    } catch {
      setError('Your browser blocked reading the clipboard. Type the code instead.')
    }
  }

  const step = !session ? 1 : stage === 'code' ? 2 : 3
  // A new view only when the text changes, so the lens flashes per keystroke, not per render.
  const lens = useMemo(
    () => (stage === 'done' ? linkedView(firstName, host) : setupView(code, host, stage === 'confirm')),
    [stage, firstName, host, code],
  )

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-20">
      <div className="flex flex-col gap-7 lg:gap-10">
        {/* On a phone the page is about one thing, typing the code: the intro is for screen readers there. */}
        <div className="flex flex-col gap-5 max-lg:sr-only">
          <p className="eyebrow">Link your glasses</p>
          <h1 className="display text-[40px] sm:text-[52px]">
            One code. <span className="dim">Your glasses show it; you approve it here.</span>
          </h1>
        </div>

        <Stepper value={stage === 'done' ? 4 : step} className="w-full">
          {STEPS.map((title, i) => (
            <StepperItem key={title} step={i + 1} className="not-last:flex-1">
              <div className="flex items-center gap-2">
                <StepperIndicator className="size-6 bg-band font-mono text-[11px] text-caption data-[state=active]:bg-headline data-[state=active]:text-canvas data-[state=completed]:bg-command data-[state=completed]:text-on-command" />
                <StepperTitle className="text-[13px] font-normal text-caption max-sm:sr-only">
                  {title}
                </StepperTitle>
              </div>
              {i < STEPS.length - 1 && (
                <StepperSeparator className="mx-3 h-px bg-edge group-data-[state=completed]/step:bg-command" />
              )}
            </StepperItem>
          ))}
        </Stepper>

        {isPending ? (
          <div role="status" aria-label="Loading" className="h-48 animate-pulse bg-band" />
        ) : !session ? (
          <Section title="Sign in" note="So your glasses know whose accounts to show.">
            <SignIn callbackPath={callbackPath} />
          </Section>
        ) : stage === 'done' ? (
          <Section title="Linked" note="Look at your glasses: they say hi.">
            <div className="flex items-center gap-3 border border-edge bg-panel p-4">
              <span className="flex size-8 items-center justify-center rounded-full bg-command text-on-command">
                <Check aria-hidden className="size-4" />
              </span>
              <p className="text-[15px] text-body">
                {clientName ?? 'Your glasses'} are linked to {session.user.email}.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/app/connections" className={pillClasses('command')}>
                Connect an app
              </Link>
              <Link href="/app" className={pillClasses('secondary')}>
                Open the mirror
              </Link>
            </div>
          </Section>
        ) : stage === 'confirm' ? (
          <Section
            title="Is this your code?"
            note="Only approve if the lens on the right matches your glasses right now."
          >
            <dl className="ruled grid-cols-1 text-[15px]">
              {[
                ['Device', clientName],
                ['Code', `${code.slice(0, 4)} ${code.slice(4)}`],
                ['Account', session.user.email],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 px-4 py-3">
                  <dt className="text-caption">{label}</dt>
                  <dd className={label === 'Code' ? 'font-mono text-headline' : 'truncate text-headline'}>
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-3">
              <CommandButton onClick={() => void decide('approve')} disabled={busy}>
                {busy ? 'Linking…' : 'Link these glasses'}
              </CommandButton>
              <CommandButton variant="secondary" onClick={() => void decide('deny')} disabled={busy}>
                Not my glasses
              </CommandButton>
            </div>
          </Section>
        ) : (
          <Section title="Enter the code" note="It’s on your glasses, and on the Sōba page in the Even app.">
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                if (code.length === USER_CODE_LENGTH) void check(code)
              }}
            >
              <InputOTP
                maxLength={USER_CODE_LENGTH}
                pattern={USER_CODE_PATTERN}
                value={code}
                onChange={(value) => {
                  setCode(value.toUpperCase())
                  setError(null)
                }}
                onComplete={(value) => void check(value.toUpperCase())}
                autoFocus
                disabled={busy}
                aria-label="Code from your glasses"
              >
                <InputOTPGroup className="gap-1.5 sm:gap-2">
                  {[0, 1, 2, 3].map((i) => (
                    <InputOTPSlot
                      key={i}
                      index={i}
                      className="w-[34px] sm:w-11"
                      aria-invalid={error ? true : undefined}
                    />
                  ))}
                </InputOTPGroup>
                <InputOTPSeparator className="text-outline max-sm:-mx-1" />
                <InputOTPGroup className="gap-1.5 sm:gap-2">
                  {[4, 5, 6, 7].map((i) => (
                    <InputOTPSlot
                      key={i}
                      index={i}
                      className="w-[34px] sm:w-11"
                      aria-invalid={error ? true : undefined}
                    />
                  ))}
                </InputOTPGroup>
              </InputOTP>
              <div className="flex flex-wrap items-center gap-3">
                <CommandButton type="submit" disabled={busy || code.length !== USER_CODE_LENGTH}>
                  {busy ? 'Checking…' : 'Continue'}
                </CommandButton>
                <CommandButton variant="secondary" onClick={() => void pasteCode()} disabled={busy}>
                  <ClipboardPaste aria-hidden className="size-4" /> Paste code
                </CommandButton>
              </div>
            </form>
          </Section>
        )}

        {error && (
          <p role="alert" className="border-l-2 border-down pl-3 text-[15px] text-down">
            {error}
          </p>
        )}
      </div>

      {/* On a phone the glasses are pinned above the form, so they stay in sight while you type. */}
      <div className="flex flex-col gap-4 max-lg:sticky max-lg:top-0 max-lg:z-20 max-lg:order-first max-lg:-mx-5 max-lg:bg-canvas max-lg:px-5 max-lg:pt-2 max-lg:pb-1 lg:sticky lg:top-28 lg:self-start">
        <GlassesDisplay
          view={lens}
          pose={stage === 'done' ? 'pair' : 'lens'}
          shake={shakes}
          stageClassName="aspect-[16/9] lg:aspect-[16/11]"
          captionClassName="max-lg:hidden"
          badge={
            <span className="lg:hidden">
              <span className="mr-2 inline-block size-1.5 animate-pulse rounded-full bg-command align-middle" />
              {stage === 'done' ? 'Your glasses say hi' : 'Your glasses, live'}
            </span>
          }
          label={
            stage === 'done' ? (
              <>
                <span className="size-1.5 rounded-full bg-command" /> What your glasses say now
              </>
            ) : (
              'Your glasses, live: the code fills in as you type'
            )
          }
        />
      </div>
    </div>
  )
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h2 className="text-[22px] tracking-[-0.03em] text-headline">{title}</h2>
        <p className="mt-1 text-[15px] text-caption">{note}</p>
      </div>
      {children}
    </section>
  )
}
