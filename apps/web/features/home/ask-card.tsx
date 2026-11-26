'use client'

import type { PortfolioConnection } from '@soba/core'
import { ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { useShell } from '@/components/shell/shell-state'
import { SiriOrb } from '@/components/ui/siri-orb'

/** Three things worth asking now, drawn from what you hold (never generic filler). */
function suggestions(connections: PortfolioConnection[]): string[] {
  const out: string[] = ['How am I doing today?']
  const biggest = connections
    .flatMap((c) => c.positions)
    .sort((a, b) => Math.abs(b.unrealizedPnlUsd) - Math.abs(a.unrealizedPnlUsd))[0]
  if (biggest) out.push(`Close half my ${biggest.symbol} ${biggest.side}`)
  const bet = connections.flatMap((c) => c.predictions)[0]
  out.push(bet ? 'What are my bets worth?' : "What's BTC at?")
  return out
}

/** Ask Sōba from Home: type, or tap a suggestion. Answers and trades open in the Ask panel. */
export function AskCard({ connections }: { connections: PortfolioConnection[] }) {
  const { openAsk } = useShell()
  const [text, setText] = useState('')
  return (
    <section aria-labelledby="ask" className="rounded-lg bg-surface p-4 shadow-sm">
      <div className="flex items-center gap-2.5">
        <SiriOrb size={28} />
        <h2 id="ask" className="text-md font-semibold text-ink">
          Ask Sōba
        </h2>
      </div>
      <form
        className="mt-3 flex items-center gap-2 rounded-md bg-control px-3 py-1.5 focus-within:ring-2 focus-within:ring-focus"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          openAsk(text.trim())
          setText('')
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Close half my ETH, or ask anything"
          aria-label="Ask Sōba"
          className="h-8 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-faint"
        />
        <button
          type="submit"
          aria-label="Ask"
          disabled={!text.trim()}
          className="grid size-7 shrink-0 place-items-center rounded-sm bg-accent text-on-accent disabled:opacity-30"
        >
          <ArrowUp className="size-4" aria-hidden />
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {suggestions(connections).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => openAsk(s)}
            className="rounded-full bg-control px-3 py-1.5 text-xs text-body transition-colors hover:bg-control-hover hover:text-ink"
          >
            {s}
          </button>
        ))}
      </div>
    </section>
  )
}
