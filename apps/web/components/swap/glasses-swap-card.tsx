'use client'

import { type Card as LensCard, lensSwapNetwork, PRESET_CHOICES, PRESETS, SWAP, VENUES } from '@soba/core'
import { actionsView } from '@soba/glass-format'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Lens } from '@/components/lens/lens'
import { Card, CardHeader } from '@/components/ui/card'
import { ChoiceMenu } from '@/components/ui/choice-menu'
import { useAlertPrefs, useSaveGlassesSettings } from '@/lib/queries'
import { settingsRoute } from '@/lib/routes'
import { perpsName, type SwapVenue } from './coins'

const SIZES = PRESET_CHOICES.swapUsd.map((n) => ({ value: String(n), label: `$${n}` }))

/**
 * The same swap on the glasses (the rail's glasses card, like Zentra's QR
 * card): this login's account card as the lens lists its swap and move
 * actions, drawn by the lens's own formatter and offered by the same rules
 * (only what can work with the money where it is now). A click moves the
 * pointer like a swipe; the one-tap amount is the glasses' swap preset.
 */
/** The swap and move actions the lens lists on this login's account card, by the server's rules. */
function lensLabels(venue: SwapVenue): string[] {
  const { conn } = venue
  const smallest = Math.min(...PRESET_CHOICES.swapUsd)
  if (venue.off) return []
  if (venue.wallet) {
    // A wallet swaps on the network holding the most that can swap, named on the label.
    const net = lensSwapNetwork(conn.spot.networks ?? [], conn.holdings)
    if (!net) return []
    const native = net.coins[0]
    const on = (asset: string) =>
      conn.holdings.find((h) => h.asset === asset && h.network === net.name)?.valueUsd ?? 0
    return [
      native && !net.nativeOnly && on(net.quote) >= smallest ? `Buy ${native} on ${net.name}` : null,
      native && on(native) >= SWAP.minUsd ? `Sell ${native} on ${net.name}` : null,
    ].filter((l): l is string => l !== null)
  }
  const quote = conn.spot.quote
  const quoteOnSpot = conn.holdings.find((h) => h.asset === quote)?.valueUsd ?? 0
  const buy = conn.spot.coins.find((c) => c !== quote)
  const top = conn.holdings.find((h) => h.asset !== quote && h.valueUsd >= SWAP.minUsd)
  const canMove = conn.can.includes('move')
  return [
    buy && quoteOnSpot >= smallest ? `Buy ${buy}` : null,
    top ? `Sell ${top.asset}` : null,
    canMove && (conn.freeUsd ?? 0) >= smallest ? 'Move to spot' : null,
    canMove && quoteOnSpot >= smallest ? `Move to ${perpsName(conn).toLowerCase()}` : null,
  ].filter((l): l is string => l !== null)
}

export function GlassesSwapCard({ venue }: { venue: SwapVenue }) {
  const { conn } = venue
  const prefs = useAlertPrefs()
  const save = useSaveGlassesSettings()
  const settings = prefs.data?.settings
  const preset = settings?.presets.swapUsd ?? PRESETS.swapUsd
  const [pointer, setPointer] = useState(0)

  const labels = lensLabels(venue)

  const card: LensCard = {
    id: 'swap-preview',
    kind: 'account',
    title: VENUES[conn.venue].name,
    mode: conn.mode,
    body: [{ text: VENUES[conn.venue].name, tone: 'normal' }],
    actions: labels.map((label) => ({ id: label, label, confirm: [] })),
  }
  const selected = labels.length ? pointer % labels.length : 0
  const view = labels.length ? actionsView(card, selected, { now: Date.now(), connected: true }) : null

  return (
    <Card aria-labelledby="glasses-swap-title">
      <CardHeader
        id="glasses-swap-title"
        title="On your glasses"
        action={
          <Link
            href={settingsRoute('glasses')}
            aria-label="Glasses settings"
            className="flex items-center gap-0.5 text-sm font-medium text-accent-ink hover:underline"
          >
            Settings
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        }
      />
      <button
        type="button"
        onClick={() => setPointer((p) => p + 1)}
        disabled={labels.length < 2}
        aria-label="Move the pointer, like a swipe on the glasses"
        className="block w-full rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent enabled:cursor-pointer"
      >
        <Lens
          view={view}
          empty={
            venue.off ? (
              <>
                {venue.off[0]}
                <br />
                {venue.off[1]}
              </>
            ) : (
              <>
                Nothing to swap yet
                <br />
                Add money to {VENUES[conn.venue].name}
              </>
            )
          }
        />
      </button>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-sm text-body">
          {labels.length > 1 ? 'Click the lens to scroll · one tap' : 'One tap'}
        </p>
        <ChoiceMenu
          label="One tap swaps or moves"
          value={String(preset)}
          options={SIZES}
          disabled={!settings || save.isPending}
          onChange={(v) =>
            settings && save.mutate({ ...settings, presets: { ...settings.presets, swapUsd: Number(v) } })
          }
        />
      </div>
    </Card>
  )
}
