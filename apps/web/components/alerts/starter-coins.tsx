'use client'

import { Star } from 'lucide-react'
import { toast } from 'sonner'
import { AssetIcon } from '@/components/kit/asset-icon'
import { useAddWatch } from '@/lib/queries'

/** The usual first coins to watch. */
const STARTER_COINS = ['BTC', 'ETH', 'SOL', 'HYPE']

/** One tap watches a coin: the usual first picks, each a chip with its icon. */
export function StarterCoins() {
  const add = useAddWatch()
  return (
    <div className="flex flex-wrap gap-2">
      {STARTER_COINS.map((symbol) => (
        <button
          key={symbol}
          type="button"
          disabled={add.isPending}
          onClick={() =>
            add.mutate(
              { kind: 'coin', symbol },
              {
                onSuccess: () =>
                  toast.success(`Watching ${symbol}`, { description: 'On your glasses and in Alerts' }),
                onError: () => toast.error('Couldn’t add that. Try again.'),
              },
            )
          }
          className="flex items-center gap-2 rounded-full bg-raised py-1.5 pr-3 pl-1.5 text-sm font-medium text-ink transition-colors hover:bg-control disabled:opacity-50"
        >
          <AssetIcon symbol={symbol} size="sm" />
          {symbol}
          <Star className="size-3.5 text-faint" aria-hidden />
        </button>
      ))}
    </div>
  )
}
