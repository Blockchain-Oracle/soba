'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { Check, Monitor, Moon, Smartphone, Sun, Wallet } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useTheme } from 'next-themes'
import { type ReactNode, useEffect, useState } from 'react'
import { WalletProvider, walletsEnabled } from '@/components/providers/wallet-provider'
import { CommandButton } from '@/components/ui/command-button'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { api } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { ago } from '@/lib/format'
import { keys, useConfig, useGlassesList, useWallets } from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { useConfirmFocus } from '@/lib/use-confirm-focus'
import { useWalletSignIn } from '@/lib/use-wallet-sign-in'
import { shortAddress } from '@/lib/venues'

/** Placeholder addresses stand in for an email on wallet and Telegram accounts. */
const hasRealEmail = (email: string) => !email.endsWith('.invalid')

/** Settings (§R8, J7): how you sign in, where you're signed in, theme, and leaving. */
export function SettingsPage() {
  return (
    <WalletProvider>
      <div className="flex max-w-[760px] flex-col gap-6">
        <div>
          <h1 className="text-heading text-headline">Settings</h1>
          <p className="text-support mt-1 text-caption">Your account, your sessions, your theme.</p>
        </div>
        <SignInMethods />
        <Sessions />
        <Appearance />
        <DeleteAccount />
      </div>
    </WalletProvider>
  )
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="panel p-5 sm:p-6">
      <h2 className="text-[18px] font-bold text-headline">{title}</h2>
      {note && <p className="mt-0.5 text-sm text-caption">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Row({ label, detail, children }: { label: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-edge py-3 last:border-b-0">
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-headline">{label}</p>
        {detail && <p className="truncate text-[13px] text-caption">{detail}</p>}
      </div>
      {children}
    </div>
  )
}

function Connected() {
  return (
    <span className="flex items-center gap-1 text-[13px] font-medium text-command">
      <Check className="size-4" aria-hidden /> Added
    </span>
  )
}

function SignInMethods() {
  const { data: session } = authClient.useSession()
  const config = useConfig()
  const accounts = useQuery({
    queryKey: ['accounts'],
    queryFn: async () => {
      const { data } = await authClient.listAccounts()
      return (data ?? []).map((a) => a.providerId)
    },
  })
  const email = session?.user.email ?? ''
  const providers = new Set(accounts.data ?? [])
  const back = () => `${window.location.origin}${ROUTES.settings}`

  return (
    <Card title="Ways to sign in" note="Use any of these. Add more so you never get locked out.">
      {hasRealEmail(email) ? (
        <Row label="Email code" detail={email}>
          <Connected />
        </Row>
      ) : (
        <AddEmail />
      )}
      {walletsEnabled && <Wallets />}
      {config.data?.signIn.google && (
        <Row label="Google" detail={providers.has('google') ? 'Signs in to this account' : 'Not added'}>
          {providers.has('google') ? (
            <Connected />
          ) : (
            <CommandButton
              size="sm"
              variant="secondary"
              onClick={() => void authClient.linkSocial({ provider: 'google', callbackURL: back() })}
            >
              Add Google
            </CommandButton>
          )}
        </Row>
      )}
      {config.data?.signIn.telegram && (
        <Row label="Telegram" detail={providers.has('telegram') ? 'Signs in to this account' : 'Not added'}>
          {providers.has('telegram') ? (
            <Connected />
          ) : (
            <CommandButton
              size="sm"
              variant="secondary"
              onClick={() => void authClient.linkSocial({ provider: 'telegram', callbackURL: back() })}
            >
              Add Telegram
            </CommandButton>
          )}
        </Row>
      )}
    </Card>
  )
}

function Wallets() {
  const wallets = useWallets()
  const client = useQueryClient()
  const add = useWalletSignIn('link')
  useEffect(() => {
    if (add.finished) void client.invalidateQueries({ queryKey: keys.wallets })
  }, [add.finished, client])
  const busy = add.step !== 'idle' && add.step !== 'connecting'
  return (
    <>
      {(wallets.data ?? []).map((w) => (
        <Row key={w.address} label={`Wallet ${shortAddress(w.address)}`} detail={`Added ${ago(w.addedAt)}`}>
          <Connected />
        </Row>
      ))}
      <Row
        label={wallets.data?.length ? 'Another wallet' : 'Wallet'}
        detail={add.error ?? 'Sign in by signing a message. Works on any network.'}
      >
        <CommandButton size="sm" variant="secondary" disabled={busy} onClick={() => void add.start()}>
          <Wallet className="size-4" aria-hidden />
          {add.step === 'signing'
            ? 'Sign the message in your wallet…'
            : add.step === 'verifying'
              ? 'Checking…'
              : 'Add a wallet'}
        </CommandButton>
      </Row>
    </>
  )
}

/** Wallet and Telegram accounts can add a real email, confirmed with a code sent to it. */
function AddEmail() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const config = useConfig()
  const [devCode, setDevCode] = useState<string | null>(null)

  async function send() {
    setError(null)
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter a valid email address.')
    setBusy(true)
    const { error } = await authClient.emailOtp.requestEmailChange({ newEmail: email })
    setBusy(false)
    if (error) return setError(error.message ?? 'Couldn’t send the code.')
    setSent(true)
    if (config.data?.devCodes) {
      const dev = await api<{ code: string }>(
        `/api/dev/sign-in-code?email=${encodeURIComponent(email)}`,
      ).catch(() => null)
      setDevCode(dev?.code ?? null)
    }
  }

  async function confirm(otp: string) {
    setBusy(true)
    const { error } = await authClient.emailOtp.changeEmail({ newEmail: email, otp })
    setBusy(false)
    if (error) {
      setCode('')
      return setError('That code is wrong or expired.')
    }
    window.location.reload()
  }

  return (
    <div className="border-b border-edge py-3">
      <p className="text-[15px] font-medium text-headline">Email code</p>
      <p className="text-[13px] text-caption">Add an email as a backup way to sign in.</p>
      {!sent ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <Input
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-9 rounded-[10px]"
            aria-label="Email"
          />
          <CommandButton size="sm" variant="secondary" type="submit" disabled={busy}>
            Send code
          </CommandButton>
        </form>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-[13px] text-caption">Enter the code we sent to {email}.</p>
          {devCode && <p className="text-[13px] text-warn">Development: the code is {devCode}</p>}
          <InputOTP
            maxLength={6}
            pattern={REGEXP_ONLY_DIGITS}
            value={code}
            onChange={setCode}
            onComplete={(v) => void confirm(v)}
            autoFocus
            aria-label={`Code sent to ${email}`}
          >
            <InputOTPGroup>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <InputOTPSlot key={i} index={i} />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </div>
      )}
      {error && <p className="mt-2 text-[13px] text-down">{error}</p>}
    </div>
  )
}

function deviceName(userAgent: string | null | undefined): { name: string; phone: boolean } {
  const ua = userAgent ?? ''
  const phone = /iPhone|Android|Mobile/i.test(ua)
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Safari\//.test(ua)
        ? 'Safari'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : 'Browser'
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'Mac'
        : /Windows/.test(ua)
          ? 'Windows'
          : ''
  return { name: os ? `${browser} on ${os}` : browser, phone }
}

/** Browsers signed in to this account (glasses are on the Glasses page). */
function Sessions() {
  const { data: current } = authClient.useSession()
  const glasses = useGlassesList()
  const client = useQueryClient()
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: async () => {
      const { data, error } = await authClient.listSessions()
      if (error) throw new Error(error.message ?? 'Couldn’t list sessions')
      return data ?? []
    },
  })
  const glassesIds = new Set((glasses.data ?? []).map((g) => g.id))
  const browsers = (sessions.data ?? []).filter((s) => !glassesIds.has(s.id))
  const refresh = () => void client.invalidateQueries({ queryKey: ['sessions'] })

  return (
    <Card
      title="Signed in"
      note="Browsers signed in to your account. Glasses are listed on the Glasses page."
    >
      {sessions.isError ? (
        <p className="text-sm text-caption">Sign in again to see your sessions.</p>
      ) : (
        browsers.map((s) => {
          const device = deviceName(s.userAgent)
          const isCurrent = s.id === current?.session.id
          return (
            <Row
              key={s.id}
              label={
                <span className="flex items-center gap-2">
                  {device.phone ? (
                    <Smartphone className="size-4 text-caption" aria-hidden />
                  ) : (
                    <Monitor className="size-4 text-caption" aria-hidden />
                  )}
                  {device.name}
                </span>
              }
              detail={isCurrent ? 'This browser' : `Signed in ${ago(new Date(s.createdAt).getTime())}`}
            >
              {!isCurrent && (
                <CommandButton
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await authClient.revokeSession({ token: s.token })
                    refresh()
                  }}
                >
                  Sign out
                </CommandButton>
              )}
            </Row>
          )
        })
      )}
      {browsers.length > 1 && (
        <CommandButton
          size="sm"
          variant="secondary"
          className="mt-3"
          onClick={async () => {
            await authClient.revokeOtherSessions()
            refresh()
          }}
        >
          Sign out everywhere else
        </CommandButton>
      )}
    </Card>
  )
}

function Appearance() {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return (
    <Card title="Theme">
      <SegmentedControl
        label="Theme"
        value={mounted ? (theme ?? 'system') : 'system'}
        onChange={setTheme}
        options={[
          { value: 'light', label: 'Light', icon: <Sun /> },
          { value: 'dark', label: 'Dark', icon: <Moon /> },
          { value: 'system', label: 'System', icon: <Monitor /> },
        ]}
      />
    </Card>
  )
}

function DeleteAccount() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const focus = useConfirmFocus(open)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    setBusy(true)
    setError(null)
    const { error } = await authClient.deleteUser({ callbackURL: '/' })
    setBusy(false)
    if (error) {
      setError(
        /fresh|session/i.test(error.message ?? '')
          ? 'For safety, sign out and in again, then delete.'
          : 'Couldn’t delete the account. Try again.',
      )
      return
    }
    router.replace(ROUTES.home)
  }

  return (
    <Card
      title="Delete account"
      note="Removes your account, every connected app and its keys, your history and linked glasses."
    >
      {!open ? (
        <CommandButton
          ref={focus.trigger}
          size="sm"
          variant="secondary"
          className="text-down"
          onClick={() => setOpen(true)}
        >
          Delete account…
        </CommandButton>
      ) : (
        <div className="flex flex-col gap-3 rounded-[12px] bg-down-soft p-4">
          <p id="delete-note" className="text-sm text-body">
            This can’t be undone. Keys Sōba holds are deleted at once. Type{' '}
            <span className="font-mono font-semibold">delete</span> to confirm.
          </p>
          <Input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="h-11 max-w-[220px] rounded-[10px]"
            aria-label="Type delete"
            aria-describedby="delete-note"
            autoFocus
          />
          <div className="flex gap-2">
            <CommandButton
              size="sm"
              disabled={typed.trim().toLowerCase() !== 'delete' || busy}
              onClick={() => void remove()}
              className="bg-down text-on-down hover:bg-down/90"
            >
              {busy ? 'Deleting…' : 'Delete everything'}
            </CommandButton>
            <CommandButton size="sm" variant="secondary" onClick={() => setOpen(false)}>
              Keep my account
            </CommandButton>
          </div>
          {error && (
            <p role="alert" className="text-sm text-down">
              {error}
            </p>
          )}
        </div>
      )}
    </Card>
  )
}
