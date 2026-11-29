'use client'

import { TRADE } from '@soba/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { Check, Mail, Monitor, ShieldCheck, Smartphone, Wallet } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useCallback, useState } from 'react'
import { ConnectedWallet, SwitchWalletButton } from '@/components/connections/connected-wallet'
import { ActionSizes } from '@/components/glasses/action-sizes'
import { GlassesSettings } from '@/components/glasses/glasses-page'
import { WalletProvider, walletsEnabled } from '@/components/providers/wallet-provider'
import { TelegramSettings } from '@/components/telegram/telegram-page'
import { Button, buttonClasses } from '@/components/ui/button'
import { type Choice, ChoiceMenu } from '@/components/ui/choice-menu'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { Loading, Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger, useTabParam } from '@/components/ui/tabs'
import { api, friendlyError } from '@/lib/api'
import { authClient, isGuest } from '@/lib/auth-client'
import { ago } from '@/lib/format'
import {
  keys,
  useAlertPrefs,
  useConfig,
  useGlassesList,
  useSaveGlassesSettings,
  useWallets,
} from '@/lib/queries'
import { ROUTES } from '@/lib/routes'
import { useConfirmFocus } from '@/lib/use-confirm-focus'
import { useWalletSignIn } from '@/lib/use-wallet-sign-in'
import { shortAddress } from '@/lib/venues'

/**
 * A visitor trying Sōba: what this tab needs, and
 * the one way to it, instead of controls a borrowed account can't use.
 */
function NeedsAccount({ title, body }: { title: string; body: string }) {
  return (
    <section className="flex flex-col items-start gap-3 rounded-xl bg-surface p-5 ring-1 ring-hairline ring-inset">
      <div>
        <p className="text-md font-medium text-ink">{title}</p>
        <p className="mt-1 text-sm text-muted-ink">{body}</p>
      </div>
      <Link href={ROUTES.signIn} className={buttonClasses('primary', 'sm')}>
        Sign up free
      </Link>
    </section>
  )
}

/** Placeholder addresses stand in for an email on wallet and Telegram accounts. */
const hasRealEmail = (email: string) => !email.endsWith('.invalid')

const SETTINGS_TABS = ['account', 'glasses', 'telegram', 'trading'] as const
type SettingsTab = (typeof SETTINGS_TABS)[number]
const TAB_LABEL: Record<SettingsTab, string> = {
  account: 'Account',
  glasses: 'Glasses',
  telegram: 'Telegram',
  trading: 'Trading',
}

/**
 * Settings: Account (how you sign in, where,
 * leaving) · Glasses · Telegram · Trading (your limit and what one tap does).
 */
export function SettingsPage() {
  const [tab, setTab] = useTabParam(SETTINGS_TABS)
  const guest = isGuest(authClient.useSession().data?.user)
  return (
    <WalletProvider>
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
        <h1 className="text-heading text-ink">Settings</h1>
        <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-5">
          <TabsList aria-label="Settings sections">
            {SETTINGS_TABS.map((t) => (
              <TabsTrigger key={t} value={t}>
                {TAB_LABEL[t]}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="account" className="flex flex-col gap-6">
            {guest ? (
              <NeedsAccount
                title="You’re trying Sōba"
                body="These are practice accounts Sōba lends you for this visit. Sign up free to connect your own."
              />
            ) : (
              <>
                <SignInMethods />
                <Sessions />
                <DeleteAccount />
              </>
            )}
          </TabsContent>
          <TabsContent value="glasses">
            {guest ? (
              <NeedsAccount
                title="Linking glasses needs your own account"
                body="To try on your G2, open Sōba there and tap Try."
              />
            ) : (
              <GlassesSettings />
            )}
          </TabsContent>
          <TabsContent value="telegram">
            {guest ? (
              <NeedsAccount
                title="Telegram needs your own account"
                body="Calls and alerts come to your own chat once you sign up."
              />
            ) : (
              <TelegramSettings />
            )}
          </TabsContent>
          <TabsContent value="trading" className="flex flex-col gap-6">
            <TradingLimit />
            <ActionSizes />
          </TabsContent>
        </Tabs>
      </div>
    </WalletProvider>
  )
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg bg-surface shadow-sm p-5 sm:p-6">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      {note && <p className="mt-0.5 text-sm text-muted-ink">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Row({
  label,
  detail,
  mark,
  children,
}: {
  label: ReactNode
  detail?: ReactNode
  mark?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline py-3 last:border-b-0">
      {mark && <span className="grid size-9 shrink-0 place-items-center rounded-md bg-raised">{mark}</span>}
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium text-ink">{label}</p>
        {detail && <p className="truncate text-sm text-muted-ink">{detail}</p>}
      </div>
      {children}
    </div>
  )
}

/** A sign-in method's logo, as it appears on its own sign-in button. */
function Logo({ src }: { src: string }) {
  return <Image src={src} alt="" width={18} height={18} className="size-[18px]" />
}

function Connected() {
  return (
    <span className="flex items-center gap-1 text-sm font-medium text-accent-ink">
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
    <Card
      title="Ways to sign in"
      note="Add a second so you never get locked out. These only sign you in: to trade or see coins, connect the app under Connect an app."
    >
      {hasRealEmail(email) ? (
        <Row label="Email" detail={email} mark={<Mail className="size-[18px] text-body" aria-hidden />}>
          <Connected />
        </Row>
      ) : (
        <AddEmail />
      )}
      {walletsEnabled && <Wallets />}
      {config.data?.signIn.google && (
        <Row label="Google" mark={<Logo src="/logos/google.svg" />}>
          {providers.has('google') ? (
            <Connected />
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void authClient.linkSocial({ provider: 'google', callbackURL: back() })}
            >
              <Logo src="/logos/google.svg" />
              Continue with Google
            </Button>
          )}
        </Row>
      )}
      {config.data?.signIn.telegram && (
        <Row label="Telegram" mark={<Logo src="/logos/telegram.svg" />}>
          {providers.has('telegram') ? (
            <Connected />
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void authClient.linkSocial({ provider: 'telegram', callbackURL: back() })}
            >
              <Logo src="/logos/telegram.svg" />
              Continue with Telegram
            </Button>
          )}
        </Row>
      )}
    </Card>
  )
}

function Wallets() {
  const wallets = useWallets()
  const client = useQueryClient()
  const add = useWalletSignIn(
    'link',
    useCallback(() => void client.invalidateQueries({ queryKey: keys.wallets }), [client]),
  )
  const busy = add.step !== 'idle' && add.step !== 'connecting'
  // The wallet the button would add: the one connected in this browser now, if any.
  const linked = (wallets.data ?? []).some((w) => w.address.toLowerCase() === add.address?.toLowerCase())
  return (
    <>
      {(wallets.data ?? []).map((w) => (
        <Row
          key={w.address}
          label={`Wallet ${shortAddress(w.address)}`}
          detail={`Signs you in · added ${ago(w.addedAt)}`}
          mark={<Wallet className="size-[18px] text-body" aria-hidden />}
        >
          <Connected />
        </Row>
      ))}
      <Row
        label={wallets.data?.length ? 'Sign in with another wallet' : 'Sign in with a wallet'}
        mark={<Wallet className="size-[18px] text-muted-ink" aria-hidden />}
        detail={
          add.error ??
          (add.address
            ? linked
              ? `${shortAddress(add.address)} already signs you in. Pick a different account in your wallet to add it`
              : `Adds ${shortAddress(add.address)} as a sign-in: you sign a message, nothing is sent`
            : 'A sign-in only: it gives Sōba no access to your money')
        }
      >
        <div className="flex flex-col items-end gap-1.5">
          {add.address && linked ? (
            <SwitchWalletButton className={buttonClasses('secondary', 'sm')} label="Use another wallet" />
          ) : (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void add.start()}>
              <Wallet className="size-4" aria-hidden />
              {add.step === 'signing'
                ? 'Sign the message in your wallet…'
                : add.step === 'verifying'
                  ? 'Checking…'
                  : add.address
                    ? `Add ${shortAddress(add.address)}`
                    : 'Add a wallet'}
            </Button>
          )}
          {add.address && !linked && !busy && (
            <ConnectedWallet address={add.address} className="justify-end" />
          )}
        </div>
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
    <div className="border-b border-hairline py-3">
      <p className="text-base font-medium text-ink">Email code</p>
      <p className="text-sm text-muted-ink">Add an email as a backup way to sign in.</p>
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
            className="h-9 rounded-sm"
            aria-label="Email"
          />
          <Button size="sm" variant="secondary" type="submit" disabled={busy}>
            Send code
          </Button>
        </form>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-sm text-muted-ink">Enter the code we sent to {email}.</p>
          {devCode && <p className="text-sm text-warn">Development: the code is {devCode}</p>}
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
      {error && (
        <InlineAlert tone="error" className="mt-2">
          {error}
        </InlineAlert>
      )}
    </div>
  )
}

const LIMITS: Choice[] = TRADE.maxOrderChoices.map((n) => ({
  value: String(n),
  label: `$${n.toLocaleString('en-US')}`,
}))

/**
 * The most one order may put at risk. The server checks every
 * ticket against it, from the website, the glasses, voice and shortcuts, and
 * an order over it says to come here.
 */
function TradingLimit() {
  const prefs = useAlertPrefs()
  const save = useSaveGlassesSettings()
  const [error, setError] = useState<string | null>(null)
  const settings = prefs.data?.settings
  const title = 'Most per order'
  return (
    <section className="rounded-lg bg-surface px-5 py-2 shadow-sm sm:px-6">
      {settings ? (
        <Row
          label={title}
          detail="Nothing larger is sent, from anywhere"
          mark={<ShieldCheck className="size-[18px] text-body" aria-hidden />}
        >
          <ChoiceMenu
            label={title}
            value={String(settings.trading.maxOrderUsd)}
            options={LIMITS}
            disabled={save.isPending}
            onChange={(v) => {
              setError(null)
              save.mutate(
                { ...settings, trading: { maxOrderUsd: Number(v) } },
                { onError: (err) => setError(friendlyError(err, 'Couldn’t save that. Try again.')) },
              )
            }}
          />
        </Row>
      ) : (
        <Loading label="Loading your limit">
          <Skeleton className="h-12" />
        </Loading>
      )}
      {error && (
        <InlineAlert tone="error" className="mb-2">
          {error}
        </InlineAlert>
      )}
    </section>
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

/** Browsers signed in to this account (glasses are in the Glasses tab). */
/** Browsers listed before "Show more": this one and the latest others. */
const SESSIONS_SHOWN = 4

function Sessions() {
  const { data: current } = authClient.useSession()
  const [all, setAll] = useState(false)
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
  // This browser first, then the most recent.
  const browsers = (sessions.data ?? [])
    .filter((s) => !glassesIds.has(s.id))
    .sort(
      (a, b) =>
        Number(b.id === current?.session.id) - Number(a.id === current?.session.id) ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  const shown = all ? browsers : browsers.slice(0, SESSIONS_SHOWN)
  const hidden = browsers.length - shown.length
  const refresh = () => void client.invalidateQueries({ queryKey: ['sessions'] })

  return (
    <Card title="Signed in" note="Browsers signed in to your account. Your glasses are in the Glasses tab.">
      {sessions.isPending ? (
        <Loading label="Loading sessions" className="flex flex-col gap-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </Loading>
      ) : sessions.isError ? (
        <p className="text-sm text-muted-ink">Sign in again to see your sessions.</p>
      ) : (
        shown.map((s) => {
          const device = deviceName(s.userAgent)
          const isCurrent = s.id === current?.session.id
          return (
            <Row
              key={s.id}
              label={
                <span className="flex items-center gap-2">
                  {device.phone ? (
                    <Smartphone className="size-4 text-muted-ink" aria-hidden />
                  ) : (
                    <Monitor className="size-4 text-muted-ink" aria-hidden />
                  )}
                  {device.name}
                </span>
              }
              detail={isCurrent ? 'This browser' : `Signed in ${ago(new Date(s.createdAt).getTime())}`}
            >
              {!isCurrent && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await authClient.revokeSession({ token: s.token })
                    refresh()
                  }}
                >
                  Sign out
                </Button>
              )}
            </Row>
          )
        })
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {hidden > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setAll(true)}>
            Show {hidden} more
          </Button>
        )}
        {browsers.length > 1 && (
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              await authClient.revokeOtherSessions()
              refresh()
            }}
          >
            Sign out everywhere else
          </Button>
        )}
      </div>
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
        <Button
          ref={focus.trigger}
          size="sm"
          variant="secondary"
          className="text-down"
          onClick={() => setOpen(true)}
        >
          Delete account…
        </Button>
      ) : (
        <div className="flex flex-col gap-3 rounded-md bg-down-soft p-4">
          <p id="delete-note" className="text-sm text-body">
            This can’t be undone. Keys Sōba holds are deleted at once. Type{' '}
            <span className="font-mono font-semibold">delete</span> to confirm.
          </p>
          <Input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="h-11 max-w-[220px] rounded-sm"
            aria-label="Type delete"
            aria-describedby="delete-note"
            autoFocus
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={typed.trim().toLowerCase() !== 'delete' || busy}
              onClick={() => void remove()}
              className="bg-down text-on-down hover:bg-down/90"
            >
              {busy ? 'Deleting…' : 'Delete everything'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>
              Keep my account
            </Button>
          </div>
          {error && <InlineAlert tone="error">{error}</InlineAlert>}
        </div>
      )}
    </Card>
  )
}
