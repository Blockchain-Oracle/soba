'use client'

import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ResponsiveDialog } from '@/components/ui/responsive-dialog'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

/**
 * The Beta, while Sōba waits in Even's review: one button, then a small dialog
 * that takes the email of your Even account. Sōba's maker adds it as a tester
 * and Even emails the invite. The `anchor` button is the page's #beta: a link
 * to /get#beta opens the form straight away.
 */
export function BetaButton({ className, anchor }: { className?: string; anchor?: boolean }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!anchor) return
    const fromHash = () => {
      if (window.location.hash === '#beta') setOpen(true)
    }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [anchor])
  return (
    <>
      <button
        id={anchor ? 'beta' : undefined}
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex h-11 items-center rounded-full border border-rule bg-control px-4 text-sm font-medium text-on-stage transition-colors hover:bg-control-hover',
          className,
        )}
      >
        Get the Beta now
      </button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        size="sm"
        title="Get Sōba's Beta"
        description="Same app, before Even lists it. Use the email of your Even Realities account."
      >
        <BetaForm />
      </ResponsiveDialog>
    </>
  )
}

function BetaForm() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  if (state === 'sent')
    return (
      <ol className="flex flex-col gap-3 text-sm text-ink">
        <li className="flex items-center gap-2 font-medium">
          <Check className="size-4 text-accent-ink" aria-hidden /> Asked. Even emails your invite.
        </li>
        <li className="text-muted-ink">1. Open “You’re invited to test Soba” on your phone.</li>
        <li className="text-muted-ink">2. Tap Accept and install.</li>
        <li className="text-muted-ink">3. Open Sōba from your Even Hub profile in the Even app.</li>
      </ol>
    )

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (event) => {
        event.preventDefault()
        setState('sending')
        setError(null)
        try {
          await api('/api/beta', { method: 'POST', json: { email } })
          setState('sent')
        } catch (err) {
          setError(err instanceof Error ? err.message : 'That didn’t go through. Try again.')
          setState('idle')
        }
      }}
    >
      <label htmlFor="beta-email" className="text-sm font-medium text-ink">
        Even account email
      </label>
      <Input
        id="beta-email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="you@example.com"
      />
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
      <Button type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send me the invite'}
      </Button>
    </form>
  )
}
