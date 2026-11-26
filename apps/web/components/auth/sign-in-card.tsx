'use client'

import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { ClipboardPaste, Wallet } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { SwitchWalletButton } from '@/components/connections/connected-wallet'
import { walletsEnabled } from '@/components/providers/wallet-provider'
import { Button, buttonClasses } from '@/components/ui/button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { api } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { useConfig } from '@/lib/queries'
import { useWalletSignIn } from '@/lib/use-wallet-sign-in'
import { shortAddress } from '@/lib/venues'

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
          <Image src="/logos/google.svg" alt="" width={18} height={18} priority /> Continue with Google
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
          <Image src="/logos/telegram.svg" alt="" width={18} height={18} priority /> Continue with Telegram
        </button>
      )}
      <div className="my-2 flex items-center gap-3 text-sm text-muted-ink">
        <span className="h-px flex-1 bg-hairline" />
        or with an email code
        <span className="h-px flex-1 bg-hairline" />
      </div>
      <EmailCode devCodes={config.data?.devCodes === true} onSignedIn={onSignedIn} />
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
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
          : wallet.address
            ? `Continue with ${shortAddress(wallet.address)}`
            : 'Continue with a wallet'
  return (
    <div className="flex flex-col gap-1.5">
      <Button
        className="w-full"
        disabled={busy && wallet.step !== 'connecting'}
        onClick={async () => {
          onError(null)
          if (await wallet.start()) onSignedIn()
        }}
      >
        <Wallet className="size-[18px]" aria-hidden /> {label}
      </Button>
      {/* A wallet already connected here is used as is: the way to pick a different one. */}
      {wallet.address && !busy && (
        <SwitchWalletButton
          className="self-center text-sm text-muted-ink underline-offset-4 hover:text-body hover:underline"
          label="Use another wallet"
        />
      )}
    </div>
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
          className="h-12 rounded-md text-base"
        />
        <Button type="submit" variant="secondary" disabled={busy}>
          {busy ? 'Sending…' : 'Send code'}
        </Button>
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
      <p id="otp-sent" className="text-sm text-muted-ink">
        We sent a 6-digit code to <span className="font-medium text-ink">{email}</span>.
      </p>
      {devCode && (
        <button
          type="button"
          onClick={() => {
            setOtp(devCode)
            void verify(devCode)
          }}
          className="flex items-center justify-between rounded-md border border-dashed border-warn/50 bg-warn-soft px-3 py-2 text-left text-sm text-warn"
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
        <Button size="sm" variant="secondary" onClick={() => void paste()} disabled={busy}>
          <ClipboardPaste aria-hidden className="size-4" /> Paste code
        </Button>
        <button
          type="button"
          disabled={cooldown > 0 || busy}
          onClick={() => void send()}
          className="touch-target text-muted-ink hover:text-ink disabled:opacity-50"
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
        </button>
        <button
          type="button"
          className="touch-target text-muted-ink hover:text-ink"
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
        <p role="status" className="text-sm text-muted-ink">
          Checking…
        </p>
      )}
      {error && (
        <InlineAlert id="otp-error" tone="error">
          {error}
        </InlineAlert>
      )}
    </div>
  )
}
