'use client'

import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { ClipboardPaste } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CommandButton } from '@/components/ui/command-button'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { authClient } from '@/lib/auth-client'
import { API_ORIGIN } from '@/lib/config'

/**
 * Sign in with Telegram (when configured) or a 6-digit email code.
 * `callbackPath` is where Telegram's login returns to, so a user coming from
 * the glasses lands back on the same link page with their code.
 */
export function SignIn({ callbackPath }: { callbackPath: string }) {
  const [telegramEnabled, setTelegramEnabled] = useState(false)
  const [email, setEmail] = useState('')
  const [stage, setStage] = useState<'email' | 'code'>('email')
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  useEffect(() => {
    fetch(`${API_ORIGIN}/api/config`)
      .then((r) => r.json())
      .then((c: { telegramLogin?: boolean }) => setTelegramEnabled(Boolean(c.telegramLogin)))
      .catch(() => setTelegramEnabled(false))
  }, [])

  async function sendCode() {
    setError(null)
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError('Enter a valid email address.')
      return
    }
    setBusy(true)
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: 'sign-in' })
    setBusy(false)
    if (error) {
      setError(error.message ?? "Couldn't send the code. Try again.")
      return
    }
    setStage('code')
    setCooldown((c) => (c > 0 ? c : 30))
  }

  async function verify(code: string) {
    setBusy(true)
    setError(null)
    const { error } = await authClient.signIn.emailOtp({ email, otp: code })
    setBusy(false)
    if (error) {
      setError('That code is wrong or expired.')
      setOtp('')
    }
  }

  async function telegram() {
    setBusy(true)
    await authClient.signIn.social({
      provider: 'telegram',
      callbackURL: `${window.location.origin}${callbackPath}`,
    })
  }

  async function pasteCode() {
    setError(null)
    try {
      const text = (await navigator.clipboard.readText()).replace(/\D/g, '').slice(0, 6)
      if (text.length !== 6) {
        setError("There's no 6-digit code in your clipboard.")
        return
      }
      setOtp(text)
      void verify(text)
    } catch {
      setError('Your browser blocked reading the clipboard. Type the code instead.')
    }
  }

  async function resend() {
    if (cooldown > 0) return
    setCooldown(30)
    await sendCode()
  }

  return (
    <div className="flex flex-col gap-6">
      {telegramEnabled && stage === 'email' && (
        <>
          <CommandButton onClick={telegram} disabled={busy} className="w-full">
            <TelegramMark /> Continue with Telegram
          </CommandButton>
          <div className="eyebrow flex items-center gap-3">
            <span className="h-px flex-1 bg-edge" />
            or with email
            <span className="h-px flex-1 bg-edge" />
          </div>
        </>
      )}

      {stage === 'email' ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void sendCode()
          }}
        >
          <label className="eyebrow" htmlFor="email">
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
            className="h-12 font-sans text-base"
          />
          <CommandButton
            type="submit"
            variant={telegramEnabled ? 'secondary' : 'primary'}
            disabled={busy}
            className="mt-1"
          >
            {busy ? 'Sending…' : 'Send code'}
          </CommandButton>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-[15px] text-caption">
            We sent a 6-digit code to <span className="text-headline">{email}</span>.
          </p>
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
          >
            <InputOTPGroup>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <InputOTPSlot key={i} index={i} aria-invalid={error ? true : undefined} />
              ))}
            </InputOTPGroup>
          </InputOTP>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <CommandButton size="sm" variant="secondary" onClick={() => void pasteCode()} disabled={busy}>
              <ClipboardPaste aria-hidden className="size-4" /> Paste code
            </CommandButton>
            <button
              type="button"
              disabled={cooldown > 0 || busy}
              onClick={() => void resend()}
              className="text-[15px] text-caption transition-colors hover:text-headline disabled:opacity-50"
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
            <button
              type="button"
              className="text-[15px] text-caption transition-colors hover:text-headline"
              onClick={() => {
                setStage('email')
                setOtp('')
                setError(null)
              }}
            >
              Different email
            </button>
          </div>
          {busy && (
            <p role="status" className="eyebrow">
              Checking…
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="border-l-2 border-down pl-3 text-[15px] text-down">
          {error}
        </p>
      )}
    </div>
  )
}

/** Telegram's paper-plane mark, drawn inline so the button never waits for an image. */
function TelegramMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="currentColor">
      <path d="M21.94 4.6 18.9 19.04c-.23 1.01-.83 1.26-1.68.79l-4.64-3.42-2.24 2.16c-.25.25-.46.46-.94.46l.33-4.74 8.63-7.8c.38-.33-.08-.52-.58-.19L7.1 13.03 2.5 11.6c-1-.31-1.02-1 .21-1.48L20.66 3.2c.83-.3 1.56.2 1.28 1.4Z" />
    </svg>
  )
}
