'use client'

import type { Mode, Position, VenueId } from '@soba/core'
import { Download, Share2 } from 'lucide-react'
import { useState } from 'react'
import { Button, buttonClasses } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { ResponsiveSheet } from '@/components/ui/responsive-sheet'
import { SITE_ORIGIN } from '@/lib/config'
import { pnlShare, SHARE_PATH, shareQuery } from '@/lib/share'

/**
 * Share a position's P/L (R6-9): the card as it will look, then a link that
 * unfurls as that card (X, Telegram), the image to save, or a post on X. The
 * card carries the move in percent and the prices, never an amount of money.
 */
export function SharePnl({ p, app, mode }: { p: Position; app: VenueId; mode: Mode }) {
  const [open, setOpen] = useState(false)
  const query = shareQuery(pnlShare(p, app, mode))
  const link = `${SITE_ORIGIN}${SHARE_PATH}?${query}`
  const image = `${SHARE_PATH}/image?${query}`
  const post = `https://x.com/intent/post?${new URLSearchParams({ text: `${p.symbol} ${p.side} on Sōba`, url: link })}`
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Share2 className="size-4" aria-hidden />
        Share P/L
      </Button>
      <ResponsiveSheet
        open={open}
        onOpenChange={setOpen}
        title={`Share your ${p.symbol} ${p.side}`}
        width="md"
      >
        <div className="flex flex-col gap-4">
          {/* biome-ignore lint/performance/noImgElement: the card is a generated image route. */}
          <img
            src={image}
            width={1200}
            height={630}
            alt="Your P/L card"
            className="h-auto w-full rounded-lg"
          />
          <div className="flex flex-wrap gap-2">
            <CopyButton text={link} label="Copy link" size="sm" variant="soft" />
            <a href={post} target="_blank" rel="noreferrer" className={buttonClasses('secondary', 'sm')}>
              Post on X<span className="sr-only"> (opens in a new tab)</span>
            </a>
            <a
              href={image}
              download={`soba-${p.symbol.toLowerCase()}.png`}
              className={buttonClasses('ghost', 'sm')}
            >
              <Download className="size-4" aria-hidden />
              Save image
            </a>
          </div>
          <p className="text-xs text-muted-ink">Shows the move and the prices. No amounts, no account.</p>
        </div>
      </ResponsiveSheet>
    </>
  )
}
