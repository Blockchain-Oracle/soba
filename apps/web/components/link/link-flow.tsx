'use client'

import { APP, type GlassView } from '@soba/core'
import { Check, ClipboardPaste } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accountLabel } from '@/components/app/app-shell'
import { SignInCard } from '@/components/auth/sign-in-card'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { WalletProvider } from '@/components/providers/wallet-provider'
import { buttonClasses, CommandButton } from '@/components/ui/command-button'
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
import { ROUTES } from '@/lib/routes'
import { useFocusOnMount } from '@/lib/use-focus-on-mount'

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
      setError('That code isn’t valid any more. Look at your glasses for the current one.')
      return
    }
    const name = KNOWN_DEVICE_CLIENTS.get(data.client_id)
    if (!name) {
      setError('This code wasn’t made by Sōba glasses, so it can’t be linked here.')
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
      setError(
        action === 'approve'
          ? 'Couldn’t link these glasses. Try again.'
          : 'Couldn’t cancel this code. Try again.',
      )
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
        <div className="flex flex-col gap-2 max-lg:sr-only">
          <h1 className="text-heading-lg text-headline">Link your glasses</h1>
          <p className="text-support text-caption">
            Your glasses show a code. Type it here and they’re yours.
          </p>
        </div>

        <Stepper value={stage === 'done' ? 4 : step} className="w-full">
          {STEPS.map((title, i) => (
            <StepperItem key={title} step={i + 1} className="not-last:flex-1">
              <div className="flex items-center gap-2">
                <StepperIndicator className="size-6 bg-control text-[11px] font-semibold text-caption data-[state=active]:bg-action data-[state=active]:text-on-action data-[state=completed]:bg-command data-[state=completed]:text-on-command" />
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
          <div role="status" className="h-48 animate-pulse rounded-[20px] bg-control">
            <span className="sr-only">Loading…</span>
          </div>
        ) : !session ? (
          <Section title="Sign in" note="So your glasses know whose accounts to show.">
            <WalletProvider>
              <SignInCard returnTo={callbackPath} onSignedIn={() => {}} />
            </WalletProvider>
          </Section>
        ) : stage === 'done' ? (
          <Section title="Linked" note="Look at your glasses: they say hi." focus>
            <div className="panel flex items-center gap-3 p-4">
              <span className="flex size-8 items-center justify-center rounded-full bg-command text-on-command">
                <Check aria-hidden className="size-4" />
              </span>
              <p className="text-[15px] text-body">
                Your glasses are linked to {accountLabel(session.user)}.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={ROUTES.apps} className={buttonClasses('primary')}>
                Connect an app
              </Link>
              <Link href={ROUTES.app} className={buttonClasses('secondary')}>
                Go to Home
              </Link>
            </div>
          </Section>
        ) : stage === 'confirm' ? (
          <Section title="Is this your code?" note="Only link if this code matches your glasses." focus>
            <dl className="panel overflow-hidden text-[15px]">
              {[
                ['Glasses', clientName],
                ['Code', `${code.slice(0, 4)} ${code.slice(4)}`],
                ['Account', accountLabel(session.user)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between gap-4 border-b border-edge px-4 py-3 last:border-b-0"
                >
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
                // Codes have letters: phones must show a full keyboard, not a number pad.
                inputMode="text"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'link-error' : undefined}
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
                  {busy ? 'Checking…' : 'Check code'}
                </CommandButton>
                <CommandButton variant="secondary" onClick={() => void pasteCode()} disabled={busy}>
                  <ClipboardPaste aria-hidden className="size-4" /> Paste code
                </CommandButton>
              </div>
            </form>
          </Section>
        )}

        {error && (
          <p
            id="link-error"
            role="alert"
            className="rounded-[10px] bg-down-soft px-3 py-2 text-[15px] text-down"
          >
            {error}
          </p>
        )}
      </div>

      {/* On a phone the glasses are pinned above the form while you type, only when the screen is tall enough to fit both. */}
      <div className="flex flex-col gap-4 max-lg:[@media(min-height:640px)]:sticky max-lg:top-0 max-lg:z-20 max-lg:order-first max-lg:-mx-4 max-lg:bg-canvas max-lg:px-4 max-lg:pt-2 max-lg:pb-1 lg:sticky lg:top-28 lg:self-start">
        <GlassesDisplay
          view={lens}
          pose={stage === 'done' ? 'pair' : 'lens'}
          shake={shakes}
          stageClassName="aspect-[16/9] max-lg:max-h-[34svh] rounded-[20px] lg:aspect-[16/11]"
          captionClassName="max-lg:hidden"
          badge={
            <span className="lg:hidden">
              <span className="mr-2 inline-block size-1.5 animate-pulse rounded-full bg-command align-middle" />
              {stage === 'done' ? 'Your glasses say hi' : 'Check this matches your glasses'}
            </span>
          }
          label={
            stage === 'done' ? (
              <>
                <span className="size-1.5 rounded-full bg-command" /> What your glasses say now
              </>
            ) : (
              'Check this matches your glasses: the code fills in as you type.'
            )
          }
        />
      </div>
    </div>
  )
}

function Section({
  title,
  note,
  focus = false,
  children,
}: {
  title: string
  note: string
  /** A step reached by acting: its heading takes focus so screen readers say where you are. */
  focus?: boolean
  children: ReactNode
}) {
  const heading = useFocusOnMount<HTMLHeadingElement>(focus)
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-[22px] font-bold tracking-[-0.02em] text-headline outline-none"
        >
          {title}
        </h2>
        <p className="mt-1 text-[15px] text-caption">{note}</p>
      </div>
      {children}
    </section>
  )
}
