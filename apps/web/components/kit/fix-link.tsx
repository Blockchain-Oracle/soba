'use client'

import { type Condition, fixHref } from '@soba/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { api, friendlyError } from '@/lib/api'

/** Resume acts on the exact login the user selected; other fixes open that login's settings. */
export function FixLink({ condition, className }: { condition: Condition; className?: string }) {
  const client = useQueryClient()
  const resume = useMutation({
    mutationFn: () =>
      api(`/api/connections/${encodeURIComponent(condition.connectionId!)}/trading`, {
        method: 'PUT',
        json: { on: true },
      }),
    onSuccess: async () => {
      await Promise.all(
        ['connections', 'portfolio', 'activity'].map((key) => client.invalidateQueries({ queryKey: [key] })),
      )
    },
  })
  const switchWorld = useMutation({
    mutationFn: () => api('/api/me/mode', { method: 'PUT', json: { mode: 'live' } }),
    onSuccess: async () => {
      await client.invalidateQueries()
      window.location.assign(fixHref(condition) ?? '/app/apps')
    },
  })
  if (!condition.fix) return null
  if (condition.fix === 'switch:real')
    return (
      <button
        type="button"
        className={className}
        disabled={switchWorld.isPending}
        onClick={() => switchWorld.mutate()}
      >
        {switchWorld.isPending ? 'Switching…' : condition.fixCopy}
      </button>
    )
  if (condition.fix.startsWith('resume:') && condition.connectionId)
    return (
      <span>
        <button
          type="button"
          className={className}
          disabled={resume.isPending}
          onClick={() => resume.mutate()}
        >
          {resume.isPending ? 'Resuming…' : condition.fixCopy}
        </button>
        {resume.error ? (
          <span role="alert">{friendlyError(resume.error, 'Could not resume. Try again.')}</span>
        ) : null}
      </span>
    )
  const href = fixHref(condition)
  return href ? (
    <Link className={className} href={href}>
      {condition.fixCopy}
    </Link>
  ) : null
}
