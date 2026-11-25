'use client'

import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { ClipboardPaste, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { walletsEnabled } from '@/components/providers/wallet-provider'
import { buttonClasses, CommandButton } from '@/components/ui/command-button'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { api } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { useConfig } from '@/lib/queries'
import { useWalletSignIn } from '@/lib/use-wallet-sign-in'
import { cn } from '@/lib/utils'

/**
 * One card for signing in and signing up (§R11): the first sign-in with any
 * method creates the account. Wallet (any network), Google and Telegram when
 * this server has them, and a 6-digit email code. `onSignedIn` runs once a
 * session exists; `returnTo` is where Google and Telegram come back to.
 */
export function SignInCard({ returnTo, onSignedIn }: { returnTo: string; onSignedIn: () => void }) {
  const config = useConfig()
  const methods = config.data?.signIn
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="flex flex-col gap-3">
      {walletsEnabled && <WalletButton onSignedIn={onSignedIn} onError={setError} />}
      {methods?.google && (
        <button
          type="button"
          className={buttonClasses('secondary', 'md', 'w-full')}
          onClick={() =>
            void authClient.signIn.social({
              provider: 'google',
              callbackURL: `${window.location.origin}${returnTo}`,
            })
          }
        >
          <GoogleMark /> Continue with Google
        </button>
      )}
      {methods?.telegram && (
        <button
          type="button"
          className={buttonClasses('secondary', 'md', 'w-full')}
          onClick={() =>
            void authClient.signIn.social({
              provider: 'telegram',
              callbackURL: `${window.location.origin}${returnTo}`,
            })
          }
        >
          <TelegramMark /> Continue with Telegram
        </button>
      )}
      <div className="my-2 flex items-center gap-3 text-[13px] text-dim">
        <span className="h-px flex-1 bg-edge" />
        or with an email code
        <span className="h-px flex-1 bg-edge" />
      </div>
      <EmailCode devCodes={config.data?.devCodes === true} onSignedIn={onSignedIn} />
      {error && (
        <p role="alert" className="rounded-[10px] bg-down-soft px-3 py-2 text-sm text-down">
          {error}
        </p>
      )}
    </div>
  )
}

function WalletButton({
  onSignedIn,
  onError,
}: {
  onSignedIn: () => void
  onError: (e: string | null) => void
}) {
  const wallet = useWalletSignIn('sign-in')
  useEffect(() => {
    if (wallet.finished) onSignedIn()
  }, [wallet.finished, onSignedIn])
  useEffect(() => onError(wallet.error), [wallet.error, onError])
  const busy = wallet.step !== 'idle'
  const label =
    wallet.step === 'connecting'
      ? 'Choose your wallet…'
      : wallet.step === 'signing'
        ? 'Sign the message in your wallet…'
        : wallet.step === 'verifying'
          ? 'Checking…'
          : 'Continue with a wallet'
  return (
    <CommandButton
      className="w-full"
      disabled={busy && wallet.step !== 'connecting'}
      onClick={async () => {
        onError(null)
        if (await wallet.start()) onSignedIn()
      }}
    >
      <Wallet className="size-[18px]" aria-hidden /> {label}
    </CommandButton>
  )
}

function EmailCode({ devCodes, onSignedIn }: { devCodes: boolean; onSignedIn: () => void }) {
  const [email, setEmail] = useState('')
  const [stage, setStage] = useState<'email' | 'code'>('email')
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [devCode, setDevCode] = useState<string | null>(null)
  /** Back from the code step: the email field takes focus again (not on first load). */
  const [emailFocus, setEmailFocus] = useState(false)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  async function send() {
    setError(null)
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError('Enter a valid email address.')
      return
    }
    setBusy(true)
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: 'sign-in' })
    setBusy(false)
    if (error) {
      setError('Couldn’t send the code. Check the address and try again.')
      return
    }
    setStage('code')
    setCooldown(30)
    // Development only (no email provider): show the code instead of sending people to the server log.
    if (devCodes) {
      const dev = await api<{ code: string }>(
        `/api/dev/sign-in-code?email=${encodeURIComponent(email)}`,
      ).catch(() => null)
      setDevCode(dev?.code ?? null)
    }
  }

  async function verify(code: string) {
    setBusy(true)
    setError(null)
    const { error } = await authClient.signIn.emailOtp({ email, otp: code })
    setBusy(false)
    if (error) {
      setError('That code is wrong or expired.')
      setOtp('')
      return
    }
    onSignedIn()
  }

  async function paste() {
    setError(null)
    try {
      const text = (await navigator.clipboard.readText()).replace(/\D/g, '').slice(0, 6)
      if (text.length !== 6) {
        setError('There’s no 6-digit code in your clipboard.')
        return
      }
      setOtp(text)
      void verify(text)
    } catch {
      setError('Your browser blocked reading the clipboard. Type the code instead.')
    }
  }

  if (stage === 'email') {
    return (
      <form
        className="flex flex-col gap-2.5"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <label htmlFor="email" className="sr-only">
          Email
        </label>
        <Input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            setError(null)
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'email-error' : undefined}
          autoFocus={emailFocus}
          className="h-12 rounded-[12px] text-base"
        />
        <CommandButton type="submit" variant="secondary" disabled={busy}>
          {busy ? 'Sending…' : 'Send code'}
        </CommandButton>
        {error && (
          <p id="email-error" role="alert" className="text-sm text-down">
            {error}
          </p>
        )}
      </form>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p id="otp-sent" className="text-sm text-caption">
        We sent a 6-digit code to <span className="font-medium text-headline">{email}</span>.
      </p>
      {devCode && (
        <button
          type="button"
          onClick={() => {
            setOtp(devCode)
            void verify(devCode)
          }}
          className="flex items-center justify-between rounded-[12px] border border-dashed border-warn/50 bg-warn-soft px-3 py-2 text-left text-sm text-warn"
        >
          <span>
            Development: your code is <span className="num font-mono font-semibold">{devCode}</span>
          </span>
          <span className="font-medium">Use it</span>
        </button>
      )}
      <InputOTP
        maxLength={6}
        pattern={REGEXP_ONLY_DIGITS}
        value={otp}
        onChange={(v) => {
          setOtp(v)
          setError(null)
        }}
        onComplete={(code) => void verify(code)}
        autoFocus
        disabled={busy}
        aria-label="Sign-in code"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'otp-error' : 'otp-sent'}
      >
        <InputOTPGroup>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <InputOTPSlot key={i} index={i} aria-invalid={error ? true : undefined} />
          ))}
        </InputOTPGroup>
      </InputOTP>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <CommandButton size="sm" variant="secondary" onClick={() => void paste()} disabled={busy}>
          <ClipboardPaste aria-hidden className="size-4" /> Paste code
        </CommandButton>
        <button
          type="button"
          disabled={cooldown > 0 || busy}
          onClick={() => void send()}
          className="touch-target text-caption hover:text-headline disabled:opacity-50"
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
        </button>
        <button
          type="button"
          className="touch-target text-caption hover:text-headline"
          onClick={() => {
            setStage('email')
            setEmailFocus(true)
            setOtp('')
            setDevCode(null)
            setError(null)
          }}
        >
          Use a different email
        </button>
      </div>
      {busy && (
        <p role="status" className="text-sm text-caption">
          Checking…
        </p>
      )}
      {error && (
        <p id="otp-error" role="alert" className={cn('text-sm text-down')}>
          {error}
        </p>
      )}
    </div>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[18px]">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.96 10.96 0 0 0 12 1 11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  )
}

/** Telegram's paper-plane mark, drawn inline so the button never waits for an image. */
function TelegramMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[18px] text-[#2AABEE]" fill="currentColor">
      <path d="M21.94 4.6 18.9 19.04c-.23 1.01-.83 1.26-1.68.79l-4.64-3.42-2.24 2.16c-.25.25-.46.46-.94.46l.33-4.74 8.63-7.8c.38-.33-.08-.52-.58-.19L7.1 13.03 2.5 11.6c-1-.31-1.02-1 .21-1.48L20.66 3.2c.83-.3 1.56.2 1.28 1.4Z" />
    </svg>
  )
}
