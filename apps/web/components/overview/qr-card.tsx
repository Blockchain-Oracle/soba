'use client'

import { VENUES, type VenueId } from '@soba/core'
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { VenueLogo } from '@/components/kit/asset-icon'
import { BrandQR } from '@/components/kit/qr'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { CopyButton } from '@/components/ui/copy-button'
import { Skeleton } from '@/components/ui/skeleton'
import { useConnections, useMe, useTelegram, useTelegramLink } from '@/lib/queries'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { shortAddress } from '@/lib/venues'

/**
 * The rail's QR card (Zentra's "Activate QR"), doing whichever real job is next:
 * receive into a connected wallet, or connect Telegram with a fresh one-time
 * link. Nothing to do: no card.
 */
export function QrCard() {
  const me = useMe()
  const connections = useConnections()
  const telegram = useTelegram()
  const mode = me.data?.viewMode ?? 'live'
  const wallet = (connections.data ?? []).find(
    (c) => (c.venue === 'gram' || c.venue === 'trust') && c.mode === mode && c.status === 'active',
  )
  if (wallet) {
    const address = wallet.meta.address ?? wallet.accountRef
    return <ReceiveCard venue={wallet.venue as VenueId} address={address} practice={mode === 'test'} />
  }
  if (telegram.data?.available && !telegram.data.linked) return <TelegramQrCard />
  return null
}

function ReceiveCard({ venue, address, practice }: { venue: VenueId; address: string; practice: boolean }) {
  return (
    <Card aria-labelledby="receive-title">
      <CardHeader
        id="receive-title"
        title="Receive"
        description={`Scan to send to your ${VENUES[venue].name}${practice ? ' (test network)' : ''}`}
        action={<VenueLogo venue={venue} size="sm" />}
        className="mb-3"
      />
      <div className="rounded-lg bg-raised p-4">
        <BrandQR
          value={address}
          label={`QR code of your ${VENUES[venue].name} address`}
          className="mx-auto w-full max-w-[176px]"
        />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 rounded-md bg-control px-3 py-2">
        <span className="num truncate text-sm text-body">{shortAddress(address)}</span>
        <CopyButton text={address} label="Copy" size="sm" variant="outline" />
      </div>
    </Card>
  )
}

/**
 * Telegram linking, usable anywhere: press Activate for a one-time link, then
 * scan it with your phone or open it on this computer, and press Start in the
 * bot. `layout="row"` puts the QR beside the words (a wide card).
 */
export function TelegramLinker({ layout = 'stack' }: { layout?: 'stack' | 'row' }) {
  const make = useTelegramLink()
  const phone = useMediaQuery('(max-width: 640px)')
  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null)
  const telegram = useTelegram(Boolean(link))
  const [now, setNow] = useState(Date.now())
  const linked = Boolean(telegram.data?.linked)
  const expired = link !== null && now > link.expiresAt
  const ready = link !== null && !expired

  // The link is made as soon as this shows (and again when it runs out), so
  // the QR is already there: nothing to press first.
  const { mutate, isPending, isError } = make
  useEffect(() => {
    if (linked || isPending || isError || (link && !expired)) return
    mutate(undefined, { onSuccess: setLink })
  }, [linked, isPending, isError, link, expired, mutate])
  useEffect(() => {
    if (!link) return
    const timer = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [link])

  if (linked) return <p className="text-sm font-medium text-up">Telegram is connected.</p>

  if (isError && !ready) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-down">
          Couldn’t make a link right now.
        </p>
        <Button size="sm" variant="secondary" onClick={() => make.reset()}>
          Try again
        </Button>
      </div>
    )
  }

  const open = ready ? (
    <a
      href={link.url}
      target="_blank"
      rel="noreferrer"
      className={buttonClasses('primary', phone ? 'md' : 'sm', phone ? 'w-full' : undefined)}
    >
      Open Telegram<span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : (
    <Skeleton className={cn('h-9', phone ? 'w-full' : 'w-32')} />
  )
  const waiting = ready && (
    <p className="flex items-center gap-2 text-xs text-muted-ink" role="status">
      <Loader2 className="size-3.5 animate-spin" aria-hidden /> Waiting for Start in Telegram
    </p>
  )

  // A phone can't scan its own screen: one button that opens the bot.
  if (phone) {
    return (
      <div className="flex flex-col gap-2">
        {open}
        {waiting}
      </div>
    )
  }

  const qr = (
    <div className={cn('shrink-0 rounded-lg bg-raised p-3', layout === 'row' ? 'w-36' : 'w-full')}>
      {ready ? (
        <BrandQR
          value={link.url}
          label="QR code that opens Sōba’s Telegram bot"
          className="mx-auto w-full max-w-[176px]"
        />
      ) : (
        <Skeleton className="mx-auto aspect-square w-full max-w-[176px]" />
      )}
    </div>
  )
  const actions = (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {open}
        {ready && <CopyButton text={link.url} label="Copy link" size="sm" variant="outline" />}
      </div>
      {waiting}
    </div>
  )
  return layout === 'row' ? (
    <div className="flex items-center gap-5">
      {qr}
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-sm text-muted-ink">Scan with your phone, then press Start.</p>
        {actions}
      </div>
    </div>
  ) : (
    <div className="flex flex-col gap-3">
      {qr}
      {actions}
    </div>
  )
}

/** The rail's Telegram card. */
function TelegramQrCard() {
  const telegram = useTelegram()
  if (telegram.data?.linked) return null
  return (
    <Card aria-labelledby="tg-title">
      <CardHeader
        id="tg-title"
        title="Connect Telegram"
        description="Calls you forward land on your glasses; receipts come back."
        className="mb-3"
      />
      <TelegramLinker />
    </Card>
  )
}
