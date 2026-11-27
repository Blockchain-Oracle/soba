import { ArrowUpRight } from 'lucide-react'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { shortHash, TESTNET_ACCOUNT, TESTNET_RUNS, testnetAddressUrl, testnetTxUrl } from '@/lib/demo'
import { cn } from '@/lib/utils'

/** Time · coin · fill · size · price · transaction. */
const COLS =
  'grid-cols-[44px_minmax(0,1fr)_auto] sm:grid-cols-[64px_minmax(0,1.1fr)_minmax(0,1fr)_96px_96px_150px]'

/** Open long and close short read green; the side, not the action, picks the colour. */
function SidePill({ action, side, className }: { action: string; side: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 rounded-md px-2 py-0.5 text-xs font-medium',
        side === 'long' ? 'bg-up/12 text-up' : 'bg-down/12 text-down',
        className,
      )}
    >
      {action} {side}
    </span>
  )
}

/**
 * The Testnet fills as a trading blotter (adapted from ssych ui's Trade
 * Journal Table): one card, a quiet column head, the runs as groups, the side
 * as a tinted pill, and every row opening its transaction on Hyperliquid's
 * Testnet explorer.
 */
export function TestnetFills() {
  const count = TESTNET_RUNS.reduce((n, run) => n + run.fills.length, 0)
  return (
    <div className="overflow-hidden rounded-2xl border border-white/8 bg-[#070b0a] shadow-[0_24px_80px_-30px_rgb(125_255_180/0.25)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-5 py-4">
        <div className="flex items-center gap-3">
          <VenueLogo venue="hyperliquid" size="md" />
          <div>
            <p className="font-medium">Hyperliquid Testnet</p>
            <p className="text-xs text-on-stage-dim tabular-nums">
              {count} fills · 27 November 2026, UTC · sent by Sōba
            </p>
          </div>
        </div>
        <a
          href={testnetAddressUrl(TESTNET_ACCOUNT)}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono text-xs transition-colors hover:bg-white/[0.08]"
        >
          {shortHash(TESTNET_ACCOUNT)} <ArrowUpRight className="size-3.5" aria-hidden />
        </a>
      </div>

      <div className={cn('grid gap-3 px-5 pt-3 pb-2 text-[11px] text-on-stage-dim max-sm:hidden', COLS)}>
        <span>Time</span>
        <span>Coin</span>
        <span>Fill</span>
        <span className="text-right">Size</span>
        <span className="text-right">Price</span>
        <span className="text-right">Transaction</span>
      </div>

      {TESTNET_RUNS.map((run) => (
        <div key={run.title}>
          <div className="border-y border-white/6 bg-white/[0.02] px-5 py-2.5">
            <p className="font-mono text-[11px] tracking-[0.06em] text-on-stage-dim uppercase">{run.title}</p>
            <p className="mt-1 text-sm text-on-stage-dim">{run.note}</p>
          </div>
          {run.fills.map((fill) => (
            <a
              key={fill.hash}
              href={testnetTxUrl(fill.hash)}
              className={cn(
                'group grid items-center gap-3 border-b border-white/[0.04] px-5 py-3 transition-colors last:border-b-0 hover:bg-white/[0.03]',
                COLS,
              )}
            >
              <span className="font-mono text-xs text-on-stage-dim tabular-nums">{fill.at}</span>
              <span className="flex min-w-0 items-center gap-2.5">
                <AssetIcon symbol={fill.coin} size="sm" />
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{fill.coin}</span>
                    <SidePill action={fill.action} side={fill.side} className="sm:hidden" />
                  </span>
                  {/* Phones: the numbers sit under the coin. */}
                  <span className="block text-xs text-on-stage-dim tabular-nums sm:hidden">
                    {fill.size} at {fill.price}
                  </span>
                </span>
              </span>
              <span className="max-sm:hidden">
                <SidePill action={fill.action} side={fill.side} />
              </span>
              <span className="text-right text-sm tabular-nums max-sm:hidden">{fill.size}</span>
              <span className="text-right text-sm tabular-nums max-sm:hidden">{fill.price}</span>
              <span className="inline-flex items-center justify-end gap-1 font-mono text-xs text-lens">
                {shortHash(fill.hash)}
                <ArrowUpRight
                  className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  aria-hidden
                />
              </span>
            </a>
          ))}
        </div>
      ))}
    </div>
  )
}
