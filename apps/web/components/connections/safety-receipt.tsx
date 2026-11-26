'use client'
import { AlertTriangle, Check, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { useFocusOnMount } from '@/lib/use-focus-on-mount'
import { cn } from '@/lib/utils'

export interface ReportLine {
  label: string
  status: 'pass' | 'warn' | 'info'
  detail?: string
}

/** What the exchange itself said about the key, shown before the user leaves the flow. */
export function SafetyReceipt({
  title,
  accountRef,
  report,
  actions,
}: {
  title: string
  accountRef?: string
  report: ReportLine[]
  actions: ReactNode
}) {
  // The flow just finished: say so by moving focus to the result.
  const heading = useFocusOnMount<HTMLHeadingElement>(true)
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <span className="flex size-11 items-center justify-center rounded-full bg-accent text-on-accent">
          <Check aria-hidden className="size-5" />
        </span>
        <div>
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-2xl font-bold tracking-[-0.02em] text-ink outline-none"
          >
            {title}
          </h2>
          {accountRef && <p className="mt-1 font-mono text-sm text-muted-ink">{accountRef}</p>}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium text-muted-ink">What the exchange reported</p>
        <ul className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline">
          {report.map((line) => (
            <li key={line.label} className="flex items-start gap-3 px-4 py-3">
              <span
                className={cn(
                  'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full',
                  line.status === 'pass' && 'bg-accent/15 text-accent-ink',
                  line.status === 'warn' && 'bg-warn/15 text-warn',
                  line.status === 'info' && 'bg-control text-muted-ink',
                )}
              >
                {line.status === 'pass' ? (
                  <Check aria-hidden className="size-3" />
                ) : line.status === 'warn' ? (
                  <AlertTriangle aria-hidden className="size-3" />
                ) : (
                  <Info aria-hidden className="size-3" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-base text-ink">{line.label}</p>
                {line.detail && <p className="text-md text-muted-ink">{line.detail}</p>}
              </div>
              <span className="sr-only">
                {line.status === 'pass' ? 'Good' : line.status === 'warn' ? 'Warning' : 'Note'}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-3">{actions}</div>
    </div>
  )
}
