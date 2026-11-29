'use client'

import { Check, Copy, MonitorSmartphone } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ResponsiveDialog } from '@/components/ui/responsive-dialog'
import { api } from '@/lib/api'
import { ROUTES } from '@/lib/routes'

interface Join {
  code: string
  command: string
  minutes: number
}

/**
 * These glasses on the Even Hub simulator (or a G2), signed in as this
 * account with nothing to type: the command carries a one-time join code.
 */
export function SimulatorJoin() {
  const [open, setOpen] = useState(false)
  const [join, setJoin] = useState<Join | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const start = async () => {
    setOpen(true)
    setError(null)
    setCopied(false)
    try {
      setJoin(await api<Join>('/api/glasses/join', { method: 'POST' }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t make a join code. Try again.')
    }
  }

  const copy = async () => {
    if (!join) return
    try {
      await navigator.clipboard.writeText(join.command)
      setCopied(true)
    } catch {}
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void start()}
        className="flex items-center gap-1.5 text-xs text-muted-ink transition-colors hover:text-ink"
      >
        <MonitorSmartphone className="size-3.5" aria-hidden />
        Use these glasses in the Even Hub simulator or on a G2
      </button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Your glasses, on the simulator or a G2"
        description="The same account, the same lens. Nothing to sign in."
      >
        <div className="flex flex-col gap-4 text-sm">
          <section className="flex flex-col gap-2">
            <h3 className="font-medium text-ink">Even Hub simulator, one command</h3>
            {error ? (
              <p className="text-down">{error}</p>
            ) : join ? (
              <>
                <code className="block rounded-lg bg-raised px-3 py-2.5 font-mono text-xs break-all text-ink ring-1 ring-hairline ring-inset">
                  {join.command}
                </code>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void copy()}>
                    {copied ? (
                      <Check className="size-4" aria-hidden />
                    ) : (
                      <Copy className="size-4" aria-hidden />
                    )}
                    {copied ? 'Copied' : 'Copy the command'}
                  </Button>
                  <span className="text-xs text-muted-ink">
                    Works once, for {join.minutes} minutes. Needs Node.
                  </span>
                </div>
              </>
            ) : (
              <p className="text-muted-ink">Making your join code…</p>
            )}
          </section>
          <section className="flex flex-col gap-1">
            <h3 className="font-medium text-ink">On a G2</h3>
            <p className="text-muted-ink">
              Open Sōba in the Even app: the lens shows a code. Type it at{' '}
              <Link href={ROUTES.link} className="text-ink underline underline-offset-2">
                usesoba.xyz/link
              </Link>
              . Not on your G2 yet?{' '}
              <Link href={ROUTES.get} className="text-ink underline underline-offset-2">
                Get Sōba
              </Link>
              .
            </p>
          </section>
        </div>
      </ResponsiveDialog>
    </>
  )
}
