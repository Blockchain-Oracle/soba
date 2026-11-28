'use client'

import { APP, type GlassView } from '@soba/core'
import { Check, ClipboardPaste } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SignInCard } from '@/components/auth/sign-in-card'
import { GlassesDisplay } from '@/components/glasses/glasses-display'
import { WalletProvider } from '@/components/providers/wallet-provider'
import { Button, buttonClasses } from '@/components/ui/button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from '@/components/ui/input-otp'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperSeparator,
  StepperTitle,
} from '@/components/ui/stepper'
import { accountLabel } from '@/lib/account'
import { authClient, isGuest } from '@/lib/auth-client'
import { KNOWN_DEVICE_CLIENTS } from '@/lib/config'
import { ROUTES } from '@/lib/routes'
import { useFocusOnMount } from '@/lib/use-focus-on-mount'

/** Codes shown on the glasses avoid look-alike characters. */
const USER_CODE_PATTERN = '^[A-Za-z0-9]+$'
const USER_CODE_LENGTH = 8
const STEPS = ['Sign in', 'Enter code', 'Confirm'] as const
/** Each box is a piece of lens: black glass, the G2's green, glowing once filled. */
const SLOT =
  'lens-glyph h-12 w-[34px] border-lens/15 bg-lens-ground text-lens sm:h-14 sm:w-11 sm:text-xl data-[active=true]:border-lens/70 data-[active=true]:ring-lens/20'

type Stage = 'code' | 'confirm' | 'done'

/** The glasses' own setup card text, with the code filling in as it is typed. */
function setupView(code: string, host: string, checking: boolean): GlassView {
  const padded = code.padEnd(USER_CODE_LENGTH, '·')
  return {
    headerLeft: APP.name,
    headerRight: checking ? 'match?' : '',
    body: [
      { text: `Link at ${host}/link`, tone: 'normal' },
      { text: `code ${padded.slice(0, 4)} ${padded.slice(4)}`, tone: code ? 'bright' : 'dim' },
    ],
    hint: 'double-tap: exit',
    freshness: 'live',
  }
}

const approvedView: GlassView = {
  headerLeft: APP.name,
  headerRight: '',
  body: [
    { text: 'Pairing approved', tone: 'bright' },
    { text: 'Return to Sōba in the Even app', tone: 'normal' },
  ],
  hint: '',
  freshness: 'live',
}

export function LinkFlow() {
  const params = useSearchParams()
  const { data: session, isPending } = authClient.useSession()
  // Real glasses link to a real account: someone trying Sōba signs up first (bug 44).
  const trying = isGuest(session?.user)
  const member = session && !trying ? session : null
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

  const step = !member ? 1 : stage === 'code' ? 2 : 3
  // A new view only when the text changes, so the lens flashes per keystroke, not per render.
  const lens = useMemo(
    () => (stage === 'done' ? approvedView : setupView(code, host, stage === 'confirm')),
    [stage, host, code],
  )

  // The glasses' light answers the page: brighter as the code goes in, warm on a wrong one, open when linked.
  const aura = error
    ? 'error'
    : stage === 'done'
      ? 'done'
      : stage === 'confirm'
        ? 'checking'
        : code
          ? 'typing'
          : 'idle'

  return (
    <div className="grid w-full items-center gap-8 lg:min-h-[calc(100svh-12rem)] lg:grid-cols-[1.15fr_1fr] lg:gap-14">
      {/* The stage: the glasses rise out of the dark, their light spilling onto the page. On a phone they stay
          pinned above the form while you type, when the screen is tall enough to fit both. It stays dark in
          light mode too: a dark card on the paper. */}
      <div
        data-theme="dark"
        className="relative order-first max-lg:[@media(min-height:640px)]:sticky max-lg:top-0 max-lg:z-20 max-lg:-mx-4 max-lg:bg-lens-ground max-lg:px-4 max-lg:pt-2 max-lg:pb-1 lg:overflow-hidden lg:rounded-2xl lg:bg-lens-ground lg:p-6"
      >
        <span aria-hidden className="link-aura" data-state={aura} />
        {code && stage === 'code' && <span key={code.length} aria-hidden className="link-beat" />}
        <div className="link-stage relative">
          <GlassesDisplay
            view={lens}
            pose={stage === 'done' ? 'pair' : 'lens'}
            shake={shakes}
            stageClassName="aspect-[16/9] max-lg:max-h-[34svh] lg:aspect-[5/4]"
            captionClassName="hidden"
          />
        </div>
        <p className="relative flex items-center justify-center gap-2 text-xs text-muted-ink lg:mt-1 lg:text-sm">
          <span className="size-1.5 rounded-full bg-lens" />
          {stage === 'done'
            ? 'Linked: your glasses show your Home next'
            : 'Check this code matches your glasses'}
        </p>
      </div>

      <div className="relative mx-auto flex w-full max-w-md flex-col gap-7">
        {/* On a phone the page is about one thing, typing the code: the intro is for screen readers there. */}
        <div className={member && stage !== 'code' ? 'sr-only' : 'max-lg:sr-only'}>
          <h1 className="text-heading-lg text-ink">Link your glasses</h1>
          <p className="mt-1 text-support text-muted-ink">
            Your glasses show a code. Type it here and they’re yours.
          </p>
        </div>

        <Stepper value={stage === 'done' ? 4 : step} className="w-full">
          {STEPS.map((title, i) => (
            <StepperItem key={title} step={i + 1} className="not-last:flex-1">
              <div className="flex items-center gap-2">
                <StepperIndicator className="size-6 bg-control text-2xs font-semibold text-muted-ink data-[state=active]:bg-accent data-[state=active]:text-on-accent data-[state=completed]:bg-accent data-[state=completed]:text-on-accent" />
                <StepperTitle className="text-sm font-normal text-muted-ink max-sm:sr-only">
                  {title}
                </StepperTitle>
              </div>
              {i < STEPS.length - 1 && (
                <StepperSeparator className="mx-3 h-px bg-hairline group-data-[state=completed]/step:bg-accent" />
              )}
            </StepperItem>
          ))}
        </Stepper>

        {isPending ? (
          <Loading label="Loading">
            <Skeleton className="h-48 rounded-xl" />
          </Loading>
        ) : !member ? (
          <Section
            title={trying ? 'Sign up' : 'Sign in'}
            note={
              trying
                ? 'You’re trying Sōba. Real glasses link to your own account: what you made while trying comes with you.'
                : 'So your glasses know whose accounts to show.'
            }
          >
            <WalletProvider>
              <SignInCard returnTo={callbackPath} onSignedIn={() => {}} />
            </WalletProvider>
          </Section>
        ) : stage === 'done' ? (
          <Section
            title="Pairing approved"
            note="Return to Sōba in the Even app. Your account appears there when your glasses finish linking."
            focus
          >
            <div className="rounded-lg bg-surface shadow-sm flex items-center gap-3 p-4">
              <span className="flex size-8 items-center justify-center rounded-full bg-accent text-on-accent">
                <Check aria-hidden className="size-4" />
              </span>
              <p className="text-base text-body">You approved this pair for {accountLabel(member.user)}.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={ROUTES.connect} className={buttonClasses('primary')}>
                Connect an app
              </Link>
              <Link href={ROUTES.app} className={buttonClasses('secondary')}>
                Go to Home
              </Link>
            </div>
          </Section>
        ) : stage === 'confirm' ? (
          <Section title="Is this your code?" note="Only link if this code matches your glasses." focus>
            <dl className="rounded-lg bg-surface shadow-sm overflow-hidden text-base">
              {[
                ['Glasses', clientName],
                ['Code', `${code.slice(0, 4)} ${code.slice(4)}`],
                ['Account', accountLabel(member.user)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between gap-4 border-b border-hairline px-4 py-3 last:border-b-0"
                >
                  <dt className="text-muted-ink">{label}</dt>
                  <dd className={label === 'Code' ? 'font-mono text-ink' : 'truncate text-ink'}>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void decide('approve')} disabled={busy}>
                {busy ? 'Linking…' : 'Link these glasses'}
              </Button>
              <Button variant="secondary" onClick={() => void decide('deny')} disabled={busy}>
                Not my glasses
              </Button>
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
                      className={SLOT}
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
                      className={SLOT}
                      aria-invalid={error ? true : undefined}
                    />
                  ))}
                </InputOTPGroup>
              </InputOTP>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={busy || code.length !== USER_CODE_LENGTH}>
                  {busy ? 'Checking…' : 'Check code'}
                </Button>
                <Button variant="secondary" onClick={() => void pasteCode()} disabled={busy}>
                  <ClipboardPaste aria-hidden className="size-4" /> Paste code
                </Button>
              </div>
              <Link href={ROUTES.get} className="text-sm text-muted-ink hover:text-ink hover:underline">
                Sōba not on your G2 yet? Get it first
              </Link>
            </form>
          </Section>
        )}

        {error && (
          <InlineAlert id="link-error" tone="error">
            {error}
          </InlineAlert>
        )}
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
          className="text-2xl font-bold tracking-[-0.02em] text-ink outline-none"
        >
          {title}
        </h2>
        <p className="mt-1 text-base text-muted-ink">{note}</p>
      </div>
      {children}
    </section>
  )
}
